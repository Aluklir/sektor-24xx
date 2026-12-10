import test from 'node:test';
import assert from 'node:assert/strict';
import { shapes, facing } from '../public/polyhedra.js';
import { dieSizes } from '../lib/dice.js';

test('every die has the correct polygons and can settle on each numbered face', () => {
  const corners = {4:3, 6:4, 8:3, 10:4, 12:5};
  for (const sides of dieSizes) {
    const shape = shapes[sides];
    assert.equal(shape.faces.length, sides);
    for (let value=1; value<=sides; value++) {
      const face = shape.faces[value-1];
      assert.equal(face.value, value);
      assert.equal(face.ids.length, corners[sides]);
      const [ax,ay] = facing(sides,value);
      const depth = ([x,y,z]) => y*Math.sin(ax)+(z*Math.cos(ay)-x*Math.sin(ay))*Math.cos(ax);
      assert.ok(depth(face.normal) > .97);
      assert.equal(depth(face.normal), Math.max(...shape.faces.map(f=>depth(f.normal))));
    }
  }
});
