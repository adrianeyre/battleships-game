import { vi } from 'vitest';

import Player from '../player';
import IPlayerProps from '../interfaces/player-config';
import IPlayer from '../interfaces/player';
import Sprite from '../sprite';
import DirectionEnum from '../enums/direction-enum';
import ImageEnum from '../enums/image-enum';
import PlayerResultEnum from '../enums/player-result-enum';

vi.mock('uuid', () => ({
  v4: () => 'uuid',
}));

describe('Player', () => {
  let defaultConfig: IPlayerProps;
  let player: IPlayer;

  beforeEach(() => {
    defaultConfig = {
      key: 'player',
      name: 'name',
      y: 1,
    };

    player = new Player(defaultConfig);
  });

  it('Should create Player class', () => {
    expect(player.key).toEqual('player');
    expect(player.id).toEqual('uuid');
    expect(player.name).toEqual('name');
    expect(player.direction).toEqual(DirectionEnum.HORIZONTAL);
    expect(player.edit).toEqual(true);
  });

  it('Should lay out a 10x10 board of sprites', () => {
    expect(player.sprites).toHaveLength(100);
    expect(player.board).toHaveLength(10);
    expect(player.board[0]).toHaveLength(10);
  });

  it('Method reset: Should reset player', () => {
    player.direction = DirectionEnum.VERTICAL;
    player.edit = false;
    player.reset();

    expect(player.direction).toEqual(DirectionEnum.HORIZONTAL);
    expect(player.edit).toEqual(true);
    expect(player.sprites).toHaveLength(100);
  });

  it('Method updateBlock: Should return ERROR when not editing', () => {
    player.edit = false;
    expect(player.updateBlock('block-that-doesnt-exist', true)).toEqual(PlayerResultEnum.ERROR);
  });

  it('Method updateBlock: Should throw when the sprite does not exist', () => {
    expect(() => player.updateBlock('block-that-doesnt-exist', true)).toThrowError(
      'No matrix or sprite found!',
    );
  });

  it('Method updateBlock: Should place every ship and finish editing', () => {
    // One ship per row, each starting at column 1, so nothing overlaps.
    const results = [1, 2, 3, 4, 5].map((row) => player.updateBlock(`player-1-${row}`, true));

    expect(results.slice(0, 4)).toEqual(Array(4).fill(PlayerResultEnum.SAFE));
    expect(results[4]).toEqual(PlayerResultEnum.DONE_EDITING);
    expect(player.edit).toEqual(false);
  });

  it('Method fire: Should miss a ship', () => {
    expect(player.fire(1, 1)).toEqual(PlayerResultEnum.MISS);
  });

  it('Method fire: Should hit a placed ship', () => {
    player.updateBlock('player-1-1', true);

    expect(player.fire(1, 1)).toEqual(PlayerResultEnum.HIT);
  });

  it('Method fire: Should report the ship sunk once every square is hit', () => {
    // The destroyer is placed first and is two squares wide.
    player.updateBlock('player-1-1', true);

    expect(player.fire(1, 1)).toEqual(PlayerResultEnum.HIT);
    expect(player.fire(2, 1)).toEqual(PlayerResultEnum.destroyer);
  });

  it('Method rotate: Should rotate ship', () => {
    expect(player.direction).toEqual(DirectionEnum.HORIZONTAL);
    player.rotate('player-1-1');
    expect(player.direction).toEqual(DirectionEnum.VERTICAL);
    player.rotate('player-1-1');
    expect(player.direction).toEqual(DirectionEnum.HORIZONTAL);
  });

  it('Method findSpriteByKey: Should return a sprite', () => {
    expect(player.findSpriteByKey('player-1-1')).toBeInstanceOf(Sprite);
  });

  it('Method findSpriteByKey: Should not find a sprite', () => {
    expect(player.findSpriteByKey('player-0-0')).toEqual(undefined);
  });

  it('Method updateBlock: Should refuse a ship that hangs off the board', () => {
    expect(player.updateBlock('player-10-1', true)).toEqual(PlayerResultEnum.SAFE);

    expect(player.board.flat().every((image) => image === ImageEnum.BLANK)).toEqual(true);
    expect(player.findSpriteByKey('player-10-1')?.image).toContain('block-07');
  });

  it('Method updateBlock: Should refuse a ship that overlaps another', () => {
    player.updateBlock('player-1-1', true);
    const board = player.board.map((line) => [...line]);

    player.updateBlock('player-1-1', true);

    expect(player.board).toEqual(board);
  });

  it('Method updateBlock: Should place a ship on a board that is offset down the page', () => {
    const opponent = new Player({ key: 'opponent', y: 12 });

    expect(opponent.name).toEqual('opponent');
    expect(opponent.updateBlock('opponent-1-1', true)).toEqual(PlayerResultEnum.SAFE);
    expect(opponent.board[0].slice(0, 2)).toEqual([
      ImageEnum.HORIZONTAL_LEFT,
      ImageEnum.HORIZONTAL_RIGHT,
    ]);
  });

  it('Method fire: Should report a plain hit on a marked square with no ship', () => {
    player.findSpriteByKey('player-1-1')?.updateImage(ImageEnum.HIT);

    expect(player.fire(1, 1)).toEqual(PlayerResultEnum.HIT);
    expect(Object.values(player.shipStatus).every(({ value }) => value === 0)).toEqual(true);
  });

  it('Method hit / miss: Should mark the square', () => {
    player.hit(1, 1);
    player.miss(2, 1);

    expect(player.findSpriteByKey('player-1-1')?.image).toContain('block-14');
    expect(player.findSpriteByKey('player-2-1')?.image).toContain('block-13');
  });

  it('Method fire / hit / miss: Should throw for a square off the board', () => {
    expect(() => player.fire(0, 0)).toThrowError('Sprite not found to fire');
    expect(() => player.hit(0, 0)).toThrowError('Sprite not found to hit');
    expect(() => player.miss(0, 0)).toThrowError('Sprite not found to miss');
  });

  it('Should give ships no size when their matrix data is missing', async () => {
    vi.resetModules();
    vi.doMock('../data/matrix', () => ({ default: [] }));
    const { default: PlayerWithoutData } = await import('../player');
    vi.doUnmock('../data/matrix');

    const withoutData = new PlayerWithoutData(defaultConfig);

    expect(Object.values(withoutData.shipStatus).every(({ size }) => size === 0)).toEqual(true);
    expect(() => withoutData.updateBlock('player-1-1', true)).toThrowError(
      'No matrix or sprite found!',
    );
  });
});
