import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const paths = require('../../Idee Site/js/entity-paths.js');
const uuid = 'AB123456-1234-1234-1234-123456789ABC';

test('shared URL identifiers retain full numeric/UUID identity and reject unsafe input', () => {
    for (const id of [1, 10001, '9223372036854775807', uuid]) assert.equal(paths.validId(id), true);
    for (const id of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, null, undefined, true, '0', '01', '1/../2', '1?admin=true', '1#token', '12345678901234567890']) assert.equal(paths.validId(id), false, String(id));
    assert.equal(paths.normalizedId(uuid), uuid.toLowerCase());
    assert.equal(paths.normalizedId(10001), '10001');
});

test('diacritics and markup become bounded readable slugs without path or query syntax', () => {
    assert.equal(paths.slug('  Bază Ștrand Târgu Mureș!  '), 'baza-strand-targu-mures');
    assert.equal(paths.slug('<img src=x onerror="alert(1)"> /?x=#'), 'img-src-x-onerror-alert-1-x');
    assert.equal(paths.slug('💙', 'Bază sportivă'), 'baza-sportiva');
    assert.equal(paths.slug('A'.repeat(200)).length, 96);
    assert.equal(paths.slug('////', '../'), 'teren');
    assert.match(paths.slug('A '.repeat(100)), /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(paths.citySlug('Târgu Mureș.'), 'targu-mures');
    for (const absent of [undefined, null, '', '   ', '...', '💙']) assert.equal(paths.citySlug(absent), '');
    assert.equal(paths.citySlug('C'.repeat(120)), 'c'.repeat(40));
});

test('every language has its own home, sports section and translated sport slugs', () => {
    assert.deepEqual([...paths.LANGUAGES], ['ro', 'hu', 'en']);
    assert.deepEqual(['ro', 'hu', 'en'].map(paths.homePath), ['', 'hu/', 'en/']);
    assert.deepEqual(['ro', 'hu', 'en'].map(paths.sportsPath), ['ro/sporturi/', 'hu/sportok/', 'en/sports/']);
    for (const [sport, ro, hu, en] of [['Fotbal', 'fotbal', 'foci', 'football'], ['Baschet', 'baschet', 'kosarlabda', 'basketball'], ['Tenis', 'tenis', 'tenisz', 'tennis'], ['Volei', 'volei', 'roplabda', 'volleyball'], ['Tenis Picior', 'tenis-de-picior', 'labtenisz', 'foot-tennis']]) {
        assert.deepEqual([paths.sportSlug(sport, 'ro'), paths.sportSlug(sport, 'hu'), paths.sportSlug(sport, 'en')], [ro, hu, en]);
        assert.equal(paths.sportFromSlug(hu, 'hu'), sport);
        assert.equal(paths.sportPath(sport, 'en'), `en/sports/${en}/`);
    }
    assert.equal(paths.sportSlug('tenis de picior'), 'tenis-de-picior');
    for (const sport of ['constructor', 'toString', '__proto__', 'Fotbal/../../private', 'Football']) assert.equal(paths.sportSlug(sport), '');
    assert.equal(paths.sportFromSlug('foci', 'ro'), '');
    assert.equal(paths.sportPath('Other', 'ro'), '');
    assert.equal(paths.homePath('xx'), '');
    assert.equal(paths.languageOf('hu/marosvasarhely/'), 'hu');
    assert.equal(paths.languageOf('terenuri/fotbal/'), 'ro');
});

test('cities keep the Romanian slug in ro/en and their Hungarian name in hu', () => {
    assert.equal(paths.cityPath('Târgu Mureș.', 'ro'), 'ro/targu-mures/');
    assert.equal(paths.cityPath('Târgu Mureș', 'hu'), 'hu/marosvasarhely/');
    assert.equal(paths.cityPath('Târgu Mureș', 'en'), 'en/targu-mures/');
    assert.equal(paths.citySportPath('Fotbal', 'Târgu Mureș', 'hu'), 'hu/marosvasarhely/foci/');
    assert.equal(paths.cityName('Reghin', 'hu'), 'Szászrégen');
    assert.equal(paths.cityName('București', 'en'), 'Bucharest');
    assert.equal(paths.cityName('Oraș Necunoscut', 'hu'), 'Oraș Necunoscut');
    assert.deepEqual(paths.cityCoordinates('Reghin'), { lat: 46.78, lon: 24.71 });
    // A city named like a section or a sport never shadows that page.
    assert.equal(paths.cityPath('Sporturi', 'ro'), 'ro/sporturi-oras/');
    assert.equal(paths.cityPath('Fotbal', 'ro'), 'ro/fotbal-oras/');
    assert.equal(paths.citySportPath('Other', 'Reghin', 'ro'), '');
    assert.equal(paths.cityPath('...', 'ro'), '');
});

test('base and court slugs avoid sport pages and bare numbers only', () => {
    assert.equal(paths.entitySlug('Baza Transilvania', 'base'), 'baza-transilvania');
    assert.equal(paths.entitySlug('Teren 1', 'court'), 'teren-1');
    assert.equal(paths.entitySlug('Teren', 'court'), 'teren');
    for (const name of ['Fotbal', 'foci', 'Football']) assert.equal(paths.entitySlug(name, 'base').startsWith('baza-'), true, name);
    assert.equal(paths.entitySlug('123', 'court'), 'teren-123');
    assert.equal(paths.entitySlug('', 'base'), 'baza');
    assert.ok(paths.entitySlug('N'.repeat(200), 'base').length <= 60);
});

test('the reviewed helper has identical browser and Node output', () => {
    const context = vm.createContext({ window: {} });
    vm.runInContext(readFileSync(new URL('../../Idee Site/js/entity-paths.js', import.meta.url), 'utf8'), context);
    const browser = context.window.SpotivityEntityPaths;
    for (const language of paths.LANGUAGES) {
        assert.equal(browser.citySportPath('Volei', 'Târgu Mureș', language), paths.citySportPath('Volei', 'Târgu Mureș', language));
        assert.equal(browser.sportsPath(language), paths.sportsPath(language));
    }
    assert.equal(browser.entitySlug('Primăvara', 'court'), paths.entitySlug('Primăvara', 'court'));
    assert.equal(Object.isFrozen(browser), true);
});
