import { expect } from 'chai';
import {
  brewedEra,
  brewedYear,
  buildFacets,
  categoriseBeer,
  deriveStyles,
  strengthBand,
} from '../src/categories.js';
import type { CatalogueBeer } from '../src/types.js';

function fakeCatalogueBeer(
  id: number,
  style: string[],
  strength: string,
  era: string,
): CatalogueBeer {
  return {
    id,
    name: `Beer ${id}`,
    description: '',
    first_brewed: '01/2010',
    food_pairing: [],
    tagline: '',
    abv: null,
    imageUrl: null,
    categories: { style, strength, era },
  };
}

describe('category derivation', () => {
  it('derives styles from the headline first and falls back to the description', () => {
    expect(
      deriveStyles('Punk IPA 2007 - 2010', 'Post Modern Classic. Spiky. Tropical. Hoppy.', ''),
    ).to.include('IPA');
    expect(deriveStyles('Black Dog', 'Hoppy Black Wheat Stout.', '')).to.include('Stout');
    expect(deriveStyles('Black Dog', 'Hoppy Black Wheat Stout.', '')).to.include('Wheat beer');
    expect(deriveStyles('Some Beer', '', 'A traditional stout with coffee.')).to.deep.equal([
      'Stout',
    ]);
    expect(deriveStyles('Mystery Brew', 'A most beguiling brew.', 'Nothing names a style.')).to.deep.equal([
      'Other',
    ]);
  });

  it('bands alcohol by volume at the documented boundaries', () => {
    expect(strengthBand(null)).to.equal('Unknown');
    expect(strengthBand(0.5)).to.equal('Alcohol-free');
    expect(strengthBand(3.9)).to.equal('Session (under 4%)');
    expect(strengthBand(4)).to.equal('Standard (4–6%)');
    expect(strengthBand(5.9)).to.equal('Standard (4–6%)');
    expect(strengthBand(6)).to.equal('Strong (6–8%)');
    expect(strengthBand(7.9)).to.equal('Strong (6–8%)');
    expect(strengthBand(8)).to.equal('Imperial (8%+)');
  });

  it('parses first_brewed in MM/YYYY and YYYY forms into eras', () => {
    expect(brewedYear('04/2007')).to.equal(2007);
    expect(brewedYear('2016')).to.equal(2016);
    expect(brewedYear('')).to.equal(null);
    expect(brewedEra('04/2007')).to.equal('2005–2009');
    expect(brewedEra('03/2012')).to.equal('2010–2014');
    expect(brewedEra('2016')).to.equal('2015–2019');
    expect(brewedEra('2021')).to.equal('2020+');
    expect(brewedEra('')).to.equal('Unknown');
  });

  it('categorises a beer and keeps the summary fields plus tagline, abv and categories', () => {
    const beer = categoriseBeer({
      id: 1,
      name: 'Punk IPA',
      description: 'Our flagship beer.',
      first_brewed: '04/2007',
      food_pairing: ['Tacos'],
      tagline: 'Spiky. Tropical. Hoppy.',
      abv: 6,
      image: '001.png',
    });

    expect(beer).to.deep.equal({
      id: 1,
      name: 'Punk IPA',
      description: 'Our flagship beer.',
      first_brewed: '04/2007',
      food_pairing: ['Tacos'],
      tagline: 'Spiky. Tropical. Hoppy.',
      abv: 6,
      imageUrl: '/beer-images/1.webp',
      categories: { style: ['IPA'], strength: 'Strong (6–8%)', era: '2005–2009' },
    });
  });

  it('leaves imageUrl null when Punk API has no image filename', () => {
    const beer = categoriseBeer({
      id: 7,
      name: 'Mystery Brew',
      description: '',
      first_brewed: '',
      food_pairing: [],
      tagline: '',
      abv: null,
      image: null,
    });

    expect(beer.imageUrl).to.equal(null);
  });

  it('builds ordered facets with counts', () => {
    const facets = buildFacets([
      fakeCatalogueBeer(1, ['IPA'], 'Strong (6–8%)', '2005–2009'),
      fakeCatalogueBeer(2, ['IPA', 'Stout'], 'Standard (4–6%)', '2015–2019'),
      fakeCatalogueBeer(3, ['Stout'], 'Strong (6–8%)', '2015–2019'),
    ]);

    expect(facets.style).to.deep.equal([
      { value: 'IPA', count: 2 },
      { value: 'Stout', count: 2 },
    ]);
    expect(facets.strength).to.deep.equal([
      { value: 'Standard (4–6%)', count: 1 },
      { value: 'Strong (6–8%)', count: 2 },
    ]);
    expect(facets.era).to.deep.equal([
      { value: '2005–2009', count: 1 },
      { value: '2015–2019', count: 2 },
    ]);
  });
});
