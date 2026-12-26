import { createRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import BattleShips from '../battle-ships';
import IBattleShipsProps from '../interfaces/battle-ships-props';
import MessageActionEnum from '../../../services/enums/message-action-enum';
import IMessage from '../../../services/interfaces/message';

// The game opens a socket to the multiplayer server as soon as it starts, so
// the transport is stubbed rather than dialled.
const emit = vi.fn();
const on = vi.fn();

vi.mock('socket.io-client', () => ({
  io: () => ({
    on: (...args: unknown[]) => on(...args),
    emit: (...args: unknown[]) => emit(...args),
  }),
}));

describe('Battle Ships', () => {
  const defaultProps: IBattleShipsProps = {};

  beforeEach(() => {
    emit.mockClear();
    vi.stubEnv('VITE_SERVER', 'http://localhost:4000');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const startGame = async () => {
    await userEvent.type(screen.getByRole('textbox'), 'Adrian');
    await userEvent.click(screen.getByRole('button', { name: 'Play Game' }));
  };

  // Hands the game a message as though the server had sent it.
  const receive = (message: Partial<IMessage>) =>
    on.mock.lastCall?.[1]({ id: 'server', name: '', message: '', colour: '', ...message });

  it('Should open on the info board rather than a board in play', () => {
    const { container } = render(<BattleShips {...defaultProps} />);

    expect(container.querySelector('.info-board')).toBeInTheDocument();
    expect(container.querySelector('.play-area')).not.toBeInTheDocument();
  });

  it('Should swap the info board for two 10x10 boards once the game starts', async () => {
    const { container } = render(<BattleShips {...defaultProps} />);

    await startGame();

    expect(container.querySelector('.info-board')).not.toBeInTheDocument();
    expect(container.querySelector('.play-area')).toBeInTheDocument();
    // 100 squares for the player, 100 for the opponent; the turn marker starts
    // hidden and so renders no image.
    expect(screen.getAllByAltText('sprite')).toHaveLength(200);
  });

  it('Should announce the player to the server on starting a game', async () => {
    render(<BattleShips {...defaultProps} />);

    await startGame();

    expect(emit).toHaveBeenCalledWith(
      'battle-ships-data',
      expect.objectContaining({ name: 'Adrian', message: 'Adrian has joined the game' }),
    );
  });

  it('Should show the game status panel once in play', async () => {
    render(<BattleShips {...defaultProps} />);

    await startGame();

    expect(screen.getByText('Game Status')).toBeInTheDocument();
  });

  it('Should preview, rotate and place a ship with the mouse', async () => {
    render(<BattleShips {...defaultProps} />);
    await startGame();
    const squares = screen.getAllByAltText('sprite');

    fireEvent.mouseOver(squares[0]);
    expect(squares[0]).toHaveAttribute('src', expect.stringContaining('block-01'));
    expect(squares[1]).toHaveAttribute('src', expect.stringContaining('block-02'));

    fireEvent.contextMenu(squares[0]);
    expect(squares[0]).toHaveAttribute('src', expect.stringContaining('block-03'));
    expect(squares[10]).toHaveAttribute('src', expect.stringContaining('block-04'));

    // Still there after hovering elsewhere, so it was placed and not previewed.
    fireEvent.click(squares[0]);
    fireEvent.mouseOver(squares[55]);
    expect(squares[0]).toHaveAttribute('src', expect.stringContaining('block-03'));
  });

  it("Should fire at a square on the opponent's board", async () => {
    render(<BattleShips {...defaultProps} />);
    await startGame();
    // The login message counts as in flight until the server answers.
    receive({ action: MessageActionEnum.MESSAGE });

    fireEvent.click(screen.getAllByAltText('sprite')[100]);

    expect(emit).toHaveBeenLastCalledWith(
      'battle-ships-data',
      expect.objectContaining({ action: MessageActionEnum.FIRE, x: 1, y: 1 }),
    );
  });

  it('Should send chat to the server', async () => {
    render(<BattleShips {...defaultProps} />);
    await startGame();

    await userEvent.type(screen.getByRole('textbox'), 'hello');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(emit).toHaveBeenLastCalledWith(
      'battle-ships-data',
      expect.objectContaining({ message: '[Adrian] hello' }),
    );
  });

  it('Should pick up server messages on the next tick of the timer', async () => {
    const { container } = render(<BattleShips {...defaultProps} />);
    vi.useFakeTimers();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Adrian' } });
    fireEvent.click(screen.getByRole('button', { name: 'Play Game' }));
    const playerId = emit.mock.lastCall?.[1].id;

    receive({ action: MessageActionEnum.START_GAME, id: playerId, message: 'Your turn' });
    expect(container.querySelector('.flash-message')).not.toBeInTheDocument();

    act(() => vi.advanceTimersByTime(1000));
    expect(container.querySelector('.flash-message')).toHaveTextContent('Your turn');

    // The turn marker is now showing; clicking it is not a move.
    const squares = screen.getAllByAltText('sprite');
    expect(squares).toHaveLength(201);
    emit.mockClear();
    fireEvent.click(squares[200]);
    expect(emit).not.toHaveBeenCalled();
  });

  it('Should return to the info board and stop the timer once logged out', async () => {
    const { container } = render(<BattleShips {...defaultProps} />);
    vi.useFakeTimers();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Adrian' } });
    fireEvent.click(screen.getByRole('button', { name: 'Play Game' }));
    expect(vi.getTimerCount()).toEqual(1);

    receive({ action: MessageActionEnum.LOGOUT });
    fireEvent.mouseOver(screen.getAllByAltText('sprite')[0]);

    expect(container.querySelector('.info-board')).toBeInTheDocument();
    expect(vi.getTimerCount()).toEqual(0);
  });

  it('Should only pass key presses on while a game is in play', async () => {
    const component = createRef<BattleShips>();
    render(<BattleShips {...defaultProps} ref={component} />);
    // Nothing to receive it yet, so this must simply not throw.
    fireEvent.keyDown(window, { keyCode: 37 });

    await startGame();
    const handleInput = vi.spyOn(component.current!.state.game!, 'handleInput');
    fireEvent.keyDown(window, { keyCode: 37 });
    expect(handleInput).toHaveBeenCalledExactlyOnceWith(37, undefined);

    receive({ action: MessageActionEnum.LOGOUT });
    fireEvent.keyDown(window, { keyCode: 37 });
    expect(handleInput).toHaveBeenCalledTimes(1);
  });

  it('Should keep the board square when the window is wider than it is tall', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 1000, 420),
    );
    const component = createRef<BattleShips>();
    render(<BattleShips {...defaultProps} ref={component} />);

    fireEvent(window, new Event('resize'));

    expect(component.current!.state).toMatchObject({
      containerWidth: 420,
      containerHeight: 420,
      containerMargin: (window.innerWidth - 1000) / 2,
      spriteWidth: 20,
      spriteHeight: 20,
    });
  });

  it('Should ignore callbacks that arrive after the game has gone', async () => {
    const component = createRef<BattleShips>();
    const { unmount } = render(<BattleShips {...defaultProps} ref={component} />);
    await startGame();
    const instance = component.current!;
    const { onClick, handleSendMessage, myTimer, updatePlayerArea } = instance as unknown as {
      onClick(key: string): void;
      handleSendMessage(message: string): void;
      myTimer(): void;
      updatePlayerArea(): void;
    };
    act(() => instance.setState({ game: undefined }));
    emit.mockClear();

    onClick('player-1-1');
    handleSendMessage('hello');
    myTimer();
    unmount();
    updatePlayerArea();

    expect(emit).not.toHaveBeenCalled();
  });
});
