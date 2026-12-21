import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { validateProject } from '../src/services/projectValidation.js';
import { projectWalls } from '../src/editor/projectGeometry.js';
import { catalog, resolveCatalogItem } from '../src/services/catalogIndex.js';
import { collectInsights } from '../src/insights/insightEngine.js';
import { levelProjects } from '../src/architecture/core/levels.js';

const directory = new URL('../src/templates/', import.meta.url);
const english = JSON.parse(readFileSync(new URL('../src/i18n/en.json', import.meta.url), 'utf8'));
const files = readdirSync(directory)
  .filter((file) => file.endsWith('.json'))
  .sort();
const load = (file) => JSON.parse(readFileSync(new URL(file, directory), 'utf8'));
const polygonArea = (poly) =>
  Math.abs(
    poly.reduce((sum, [x, y], index) => {
      const [nx, ny] = poly[(index + 1) % poly.length];
      return sum + x * ny - nx * y;
    }, 0),
  ) / 2e6;

test('the template gallery includes all furnished plans', () => {
  assert.deepEqual(
    files.map((file) => file.slice(0, -5)),
    [
      'loft-office',
      'one-bed-open-plan',
      'polish-block-flat',
      'studio-flat',
      'three-bed-two-bath',
      'townhouse-ground-floor',
      'two-bed-family',
      'two-storey-townhouse',
      'walk-through-flat',
    ],
  );
});

for (const file of files) {
  const id = file.slice(0, -5);
  test(`${id} has template metadata with English names`, () => {
    const document = load(file);
    assert.deepEqual(Object.keys(document).sort(), ['project', 'template']);
    const { template } = document;
    assert.deepEqual(Object.keys(template).sort(), ['descriptionKey', 'id', 'nameKey', 'tags']);
    assert.equal(template.id, id);
    assert.equal(template.nameKey, `ui.template.${id.replaceAll('-', '.')}`);
    assert.equal(template.descriptionKey, `${template.nameKey}.description`);
    assert.ok(template.tags.every((tag) => /^[a-z0-9-]+(:\d+)?$/.test(tag)));
    assert.ok(template.tags.includes('apartment') || template.tags.includes('house'));
    assert.equal(template.tags.filter((tag) => /^bedrooms:\d+$/.test(tag)).length, 1);
    assert.ok(english[template.nameKey]?.trim());
    assert.match(english[template.descriptionKey] || '', /\d+ m²/);
  });

  test(`${id} is a valid furnished project matching its description`, () => {
    const { template, project } = load(file);
    assert.doesNotThrow(() => validateProject(project));
    assert.equal(project.layoutType, 'empty');
    const floors = levelProjects(project).map((floor) => floor.project);
    const rooms = floors.flatMap((floor) => floor.architecture.rooms);
    const settings = Object.assign({}, ...floors.map((floor) => floor.rooms));
    assert.ok(rooms.length >= 4);
    for (const room of rooms) {
      assert.ok(room.name?.trim(), `${room.id} needs a name`);
      assert.equal(settings[room.id]?.name, room.name);
      assert.ok(settings[room.id].use, `${room.id} needs a use`);
    }
    const total = rooms.reduce((sum, room) => sum + polygonArea(room.poly), 0);
    const described = Number(english[template.descriptionKey].match(/(\d+) m²/)[1]);
    assert.ok(
      Math.abs(total - described) <= described * 0.15,
      `${total.toFixed(1)} m² is not within 15% of ${described} m²`,
    );
    const bedrooms = Number(template.tags.find((tag) => tag.startsWith('bedrooms:')).slice(9));
    assert.equal(Object.values(settings).filter((room) => room.use === 'bedroom').length, bedrooms);
    const walls = floors.flatMap((floor) => projectWalls(floor));
    const furniture = floors.flatMap((floor) => floor.furniture);
    const openings = furniture.filter((item) => /^(door|window)/.test(item.type));
    assert.ok(openings.some((item) => item.type === 'doorentry'));
    assert.ok(openings.some((item) => item.type.startsWith('window')));
    for (const opening of openings)
      assert.ok(
        walls.some((wall) => wall.id === opening.wallId),
        `${opening.id} must sit on a wall`,
      );
    for (const window of openings.filter((item) => item.type.startsWith('window')))
      assert.equal(walls.find((wall) => wall.id === window.wallId).type, 'exterior');
    const furnishings = furniture.filter((item) => !openings.includes(item));
    assert.ok(furnishings.length >= 20);
    for (const item of furnishings)
      assert.ok(resolveCatalogItem(catalog, item.catalogItemId), `${item.id} needs a catalog item`);
  });

  test(`${id} has no suggestion warnings`, () => {
    const { project } = load(file);
    const { insights } = collectInsights(project, { catalog });
    assert.deepEqual(
      insights.filter((insight) => insight.severity !== 'info').map((insight) => insight.summary),
      [],
    );
  });
}

test('every template toilet has full side and front clearance', () => {
  for (const file of files) {
    const { project } = load(file);
    const { insights } = collectInsights(project, { catalog, rulePack: { tolerance: 0 } });
    assert.deepEqual(
      insights
        .filter((insight) => insight.rule === 'bathroom.toiletClearance')
        .map((i) => i.summary),
      [],
      file,
    );
  }
});
