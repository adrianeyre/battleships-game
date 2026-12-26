import { vi } from 'vitest';
import { v4 } from 'uuid';

import Game from '../game';
import PlayerResultEnum from '../enums/player-result-enum';
import DirectionEnum from '../enums/direction-enum';
import MessageActionEnum from '../../services/enums/message-action-enum';
import IMessage from '../../services/interfaces/message';

const { on, emit } = vi.hoisted(() => ({ on: vi.fn(), emit: vi.fn() }));

vi.mock('socket.io-client', () => ({ io: () => ({ on, emit }) }));
vi.mock('uuid', () => ({ v4: vi.fn() }));

const PLAYER_ID = 'player-id';
const OPPONENT_ID = 'opponent-id';

describe('Game', () => {
  let game: Game;

  const receive = (message: Partial<IMessage>) =>
    on.mock.lastCall?.[1]({ id: OPPONENT_ID, name: 'them', message: '', colour: '', ...message });

  const receiveFire = (x?: number, y?: number) =>
    receive({ action: MessageActionEnum.FIRE, currentUser: OPPONENT_ID, x, y });

  const sent = () => emit.mock.calls.map(([, message]) => message as IMessage);

  // One ship per row, each starting at column 1, so nothing overlaps.
  const placeShips = () =>
    [1, 2, 3, 4, 5].forEach((row) => game.handleInput(PlayerResultEnum.SELECT, `player-1-${row}`));

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv('VITE_SERVER', 'http://localhost:4000');
    vi.mocked(v4 as () => string)
      .mockReset()
      .mockReturnValueOnce(PLAYER_ID)
      .mockReturnValueOnce(OPPONENT_ID);

    game = new Game({ playerName: 'Adrian' });
    emit.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('Should create both players and announce the login', () => {
    vi.mocked(v4 as () => string).mockReturnValue('id');
    const { players, isGameInPlay } = new Game({ playerName: 'Adrian' });

    expect(isGameInPlay).toEqual(false);
    expect(players.map(({ name }) => name)).toEqual(['Adrian', 'opponent']);
    expect(sent()).toEqual([
      {
        action: MessageActionEnum.LOGIN,
        id: 'id',
        name: 'Adrian',
        colour: '',
        message: 'Adrian has joined the game',
      },
    ]);
  });

  describe('Setting up the board', () => {
    it('Should preview a ship on hover without placing it', () => {
      game.handleInput(PlayerResultEnum.HOVER, 'player-1-1');

      expect(game.players[0].findSpriteByKey('player-1-1')?.isImageBlank()).toEqual(false);
      expect(game.players[0].board.flat().every((image) => image === 'blank')).toEqual(true);
    });

    it('Should rotate the ship on right click', () => {
      game.handleInput(PlayerResultEnum.RIGHT_SELECT, 'player-1-1');

      expect(game.players[0].direction).toEqual(DirectionEnum.VERTICAL);
    });

    it('Should tell the server once every ship is placed', () => {
      placeShips();

      expect(game.players[0].edit).toEqual(false);
      expect(sent()).toEqual([
        expect.objectContaining({ action: MessageActionEnum.SETUP_COMPLETE, id: PLAYER_ID }),
      ]);
    });

    it.each([PlayerResultEnum.HOVER, PlayerResultEnum.SELECT, PlayerResultEnum.RIGHT_SELECT])(
      'Should ignore input %i without a square',
      (input) => {
        game.handleInput(input);

        expect(game.players[0].sprites.every((sprite) => sprite.isImageBlank())).toEqual(true);
        expect(game.players[0].direction).toEqual(DirectionEnum.HORIZONTAL);
      },
    );
  });

  describe('Firing', () => {
    it('Should send the square fired at', () => {
      game.handleInput(PlayerResultEnum.FIRE, 'opponent-3-4');

      expect(sent()).toEqual([
        expect.objectContaining({
          action: MessageActionEnum.FIRE,
          currentUser: PLAYER_ID,
          x: 3,
          y: 4,
        }),
      ]);
    });

    it('Should ignore a shot without a square', () => {
      game.handleInput(PlayerResultEnum.FIRE);

      expect(emit).not.toHaveBeenCalled();
    });

    it('Should hold further shots until the server replies', () => {
      game.handleInput(PlayerResultEnum.FIRE, 'opponent-3-4');
      game.handleInput(PlayerResultEnum.FIRE, 'opponent-3-5');
      expect(emit).toHaveBeenCalledTimes(1);

      receive({ action: MessageActionEnum.MESSAGE });
      game.handleInput(PlayerResultEnum.FIRE, 'opponent-3-5');
      expect(emit).toHaveBeenCalledTimes(2);
    });

    it('Should throw when the square does not exist', () => {
      expect(() => game.handleInput(PlayerResultEnum.FIRE, 'opponent-0-0')).toThrowError(
        'No sprite found to fire!',
      );
    });

    it.each([
      ['hit', MessageActionEnum.HIT, 'block-14'],
      ['miss', MessageActionEnum.MISS, 'block-13'],
    ])('Should mark a %s and not allow a second shot there', (_name, action, image) => {
      game.handleInput(PlayerResultEnum.FIRE, 'opponent-3-4');
      receive({ action, currentUser: PLAYER_ID });

      expect(game.players[1].findSpriteByKey('opponent-3-4')?.image).toContain(image);

      emit.mockClear();
      game.handleInput(PlayerResultEnum.FIRE, 'opponent-3-4');
      expect(emit).not.toHaveBeenCalled();
    });

    it.each([MessageActionEnum.HIT, MessageActionEnum.MISS])(
      'Should throw on result %i when no shot was fired',
      (action) => {
        expect(() => receive({ action, currentUser: PLAYER_ID })).toThrowError(
          'No Player or fireX or fireY not set!',
        );
      },
    );

    it.each([MessageActionEnum.HIT, MessageActionEnum.MISS])(
      "Should ignore result %i of the opponent's shot",
      (action) => {
        receive({ action, currentUser: OPPONENT_ID });

        const sprites = game.players.flatMap((player) => player.sprites);
        expect(sprites.every((sprite) => sprite.isImageBlank())).toEqual(true);
      },
    );
  });

  describe('Being fired at', () => {
    beforeEach(() => {
      placeShips();
      emit.mockClear();
    });

    it('Should report a miss', () => {
      receiveFire(10, 10);

      expect(sent().map(({ action }) => action)).toEqual([MessageActionEnum.MISS]);
    });

    it('Should report a hit', () => {
      receiveFire(1, 1);

      expect(sent().map(({ action }) => action)).toEqual([MessageActionEnum.HIT]);
    });

    it('Should report a sunk ship by name', () => {
      receiveFire(1, 1);
      emit.mockClear();
      receiveFire(2, 1);

      expect(sent()).toEqual([
        expect.objectContaining({ action: MessageActionEnum.HIT }),
        expect.objectContaining({
          action: MessageActionEnum.SUNK,
          ship: PlayerResultEnum.destroyer,
        }),
      ]);
    });

    it('Should report the fleet destroyed once every ship is sunk', () => {
      const occupied = game.players[0].sprites.filter((sprite) => !sprite.isImageBlank());
      occupied.forEach(({ xPos, yPos }) => receiveFire(xPos, yPos));

      expect(sent().at(-1)).toEqual(
        expect.objectContaining({ action: MessageActionEnum.DESTROYED }),
      );
    });

    it("Should ignore the echo of the player's own shot", () => {
      receive({ action: MessageActionEnum.FIRE, currentUser: PLAYER_ID, x: 1, y: 1 });

      expect(emit).not.toHaveBeenCalled();
    });

    it.each([
      [undefined, 1],
      [1, undefined],
    ])('Should throw when the shot is at x %s, y %s', (x, y) => {
      expect(() => receiveFire(x, y)).toThrowError('No X, Y or Current User set!');
    });

    it('Should throw when the message does not say whose turn it is', () => {
      expect(() => receive({ action: MessageActionEnum.FIRE, x: 1, y: 1 })).toThrowError(
        'No X, Y or Current User set!',
      );
    });

    it('Should throw when no other player can receive the shot', () => {
      game.players.forEach((player) => (player.id = OPPONENT_ID));

      expect(() => receiveFire(1, 1)).toThrowError(
        'playerRequesting or playerReceiving not found!',
      );
    });
  });

  describe('Server announcements', () => {
    it('Should show the turn marker only on messages for this player', () => {
      receive({ action: MessageActionEnum.START_GAME, id: PLAYER_ID });
      expect(game.turnSprite.visable).toEqual(true);

      receive({ action: MessageActionEnum.START_GAME, id: OPPONENT_ID });
      expect(game.turnSprite.visable).toEqual(false);
    });

    it.each([MessageActionEnum.START_GAME, MessageActionEnum.SUNK])(
      'Should flash announcement %i for five seconds',
      (action) => {
        receive({ action, message: 'Announcement' });
        expect(game.flashMessage?.message).toEqual('Announcement');

        vi.advanceTimersByTime(4999);
        expect(game.flashMessage).toBeDefined();

        vi.advanceTimersByTime(1);
        expect(game.flashMessage).toBeUndefined();
        expect(vi.getTimerCount()).toEqual(0);
      },
    );

    it('Should flash the result and reset both boards on game over', () => {
      placeShips();
      receive({ action: MessageActionEnum.GAME_OVER, message: 'You win' });

      expect(game.flashMessage?.message).toEqual('You win');
      expect(game.players[0].edit).toEqual(true);
      expect(
        game.players.flatMap(({ sprites }) => sprites).every((sprite) => sprite.isImageBlank()),
      ).toEqual(true);
    });

    it('Should take the game out of play on logout', () => {
      game.isGameInPlay = true;
      receive({ action: MessageActionEnum.LOGOUT });

      expect(game.isGameInPlay).toEqual(false);
    });
  });

  it('Method sendMessage: Should prefix chat with the player name', () => {
    game.sendMessage('hello');

    expect(sent()).toEqual([
      expect.objectContaining({ action: MessageActionEnum.MESSAGE, message: '[Adrian] hello' }),
    ]);
  });

  it('Method handleTimer: Should do nothing', () => {
    expect(game.handleTimer()).toBeUndefined();
    expect(emit).not.toHaveBeenCalled();
  });
});
