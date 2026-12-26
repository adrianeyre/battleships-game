import { vi } from 'vitest';

import Data from '../data';
import MessageActionEnum from '../enums/message-action-enum';
import IMessage from '../interfaces/message';

const { io, on, emit } = vi.hoisted(() => {
  const on = vi.fn();
  const emit = vi.fn();
  return { on, emit, io: vi.fn(() => ({ on, emit })) };
});

vi.mock('socket.io-client', () => ({ io }));

describe('Data', () => {
  const handleData = vi.fn();
  const handleMessageReceived = vi.fn();

  const buildMessage = (action: MessageActionEnum): IMessage => ({
    action,
    id: 'other-id',
    name: 'other',
    message: 'message',
    colour: 'red',
  });

  const buildData = () =>
    new Data({ handleData, handleMessageReceived, id: 'player-id', name: 'player' });

  const receive = (message: IMessage) => on.mock.lastCall?.[1](message);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('VITE_SERVER', 'http://localhost:4000');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('Should throw when the server is not configured', () => {
    vi.stubEnv('VITE_SERVER', '');

    expect(buildData).toThrowError('VITE_SERVER needs setting in your environment!');
    expect(io).not.toHaveBeenCalled();
  });

  it('Should connect to the configured server', () => {
    buildData();

    expect(io).toHaveBeenCalledWith('http://localhost:4000');
    expect(on).toHaveBeenCalledWith('battle-ships-data', expect.any(Function));
  });

  it('Method sendMessage: Should emit the message', () => {
    const message = buildMessage(MessageActionEnum.MESSAGE);

    buildData().sendMessage(message);

    expect(emit).toHaveBeenCalledWith('battle-ships-data', message);
  });

  it.each([
    MessageActionEnum.FIRE,
    MessageActionEnum.HIT,
    MessageActionEnum.MISS,
    MessageActionEnum.GAME_OVER,
    MessageActionEnum.LOGOUT,
    MessageActionEnum.SUNK,
    MessageActionEnum.START_GAME,
  ])('Should hand game action %i to the game and log it', (action) => {
    const data = buildData();
    const message = buildMessage(action);

    receive(message);

    expect(handleMessageReceived).toHaveBeenCalledTimes(1);
    expect(handleData).toHaveBeenCalledWith(message);
    expect(data.messages).toEqual([message]);
  });

  it('Should log chat messages newest first without troubling the game', () => {
    const data = buildData();
    const first = { ...buildMessage(MessageActionEnum.MESSAGE), message: 'first' };
    const second = { ...buildMessage(MessageActionEnum.MESSAGE), message: 'second' };

    receive(first);
    receive(second);

    expect(handleData).not.toHaveBeenCalled();
    expect(data.messages).toEqual([second, first]);
  });

  it('Should answer a check with a response and not log it', () => {
    const data = buildData();

    receive(buildMessage(MessageActionEnum.CHECK));

    expect(emit).toHaveBeenCalledWith('battle-ships-data', {
      action: MessageActionEnum.RESPOND,
      id: 'player-id',
      name: 'player',
      message: '',
      colour: '',
    });
    expect(data.messages).toEqual([]);
  });
});
