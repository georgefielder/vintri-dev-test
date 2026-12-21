<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch, type Ref } from 'vue';
import Button from 'primevue/button';
import Dialog from 'primevue/dialog';
import InputText from 'primevue/inputtext';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import Toast from 'primevue/toast';
import { useToast } from 'primevue/usetoast';
import BrandMark from './components/BrandMark.vue';
import {
  fetchCatalogue,
  fetchRatings as getRatings,
  fetchRatingsSummary,
  submitRating as postRating,
} from './api';
import type {
  BeerRatingSummary,
  CatalogueBeer,
  CatalogueResponse,
  RatingRecord,
  RatingsResponse,
} from './types';

const STORAGE_KEY = 'vintri-dev-test-x-user';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
const PAGE_SIZE = 24;

const toast = useToast();

const storedEmail =
  typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) ?? '' : '';
const email = ref(storedEmail);
const query = ref('');
const FACET_GROUPS = [
  { key: 'style', label: 'Style' },
  { key: 'strength', label: 'Strength' },
  { key: 'era', label: 'First brewed' },
] as const;

type FacetGroupKey = (typeof FACET_GROUPS)[number]['key'];

const selectedStyles = ref<string[]>([]);
const selectedStrengths = ref<string[]>([]);
const selectedEras = ref<string[]>([]);

/** The three category groups behave identically — they differ only by the beer field they read. */
const selections: Record<FacetGroupKey, Ref<string[]>> = {
  style: selectedStyles,
  strength: selectedStrengths,
  era: selectedEras,
};

function beerFacetValues(beer: CatalogueBeer, group: FacetGroupKey): string[] {
  if (group === 'style') return beer.categories.style;
  return [group === 'strength' ? beer.categories.strength : beer.categories.era];
}

const page = ref(1);

const catalogue = ref<CatalogueResponse | null>(null);
const catalogueLoading = ref(false);
const catalogueError = ref('');
const catalogueCache = ref<string | null>(null);

const rateDialogOpen = ref(false);
const selectedBeer = ref<CatalogueBeer | null>(null);
const ratingValue = ref<number | null>(null);
const hoverRating = ref<number | null>(null);
const comments = ref('');
const submitting = ref(false);
const ratingsSummary = ref<RatingsResponse | null>(null);
const ratingSummaries = ref<Record<number, BeerRatingSummary>>({});

const emailValid = computed(() => EMAIL_PATTERN.test(email.value.trim()));

function notify(severity: 'success' | 'error', summary: string, detail: string, life: number): void {
  toast.add({ severity, summary, detail, life });
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.length > 0 ? error.message : fallback;
}

function saveEmail(): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, email.value);
  }
}

async function loadCatalogue(): Promise<void> {
  if (!emailValid.value) return;
  catalogueLoading.value = true;
  catalogueError.value = '';
  try {
    const result = await fetchCatalogue(email.value.trim());
    catalogue.value = result.catalogue;
    catalogueCache.value = result.cache;
    void loadRatingSummary();
  } catch (error) {
    catalogueError.value = errorMessage(error, 'Could not load the catalogue.');
  } finally {
    catalogueLoading.value = false;
  }
}

async function loadRatingSummary(): Promise<void> {
  if (!emailValid.value) return;
  try {
    const summary = await fetchRatingsSummary(email.value.trim());
    const byBeer: Record<number, BeerRatingSummary> = {};
    for (const beer of summary.beers) byBeer[beer.beerId] = beer;
    ratingSummaries.value = byBeer;
  } catch {
    // Without the summary the cards simply show no ratings yet.
  }
}

interface RatingView {
  stars: string;
  average: string;
  countLabel: string;
  myRating: number | null;
}

const ratingViews = computed<Record<number, RatingView>>(() => {
  const views: Record<number, RatingView> = {};
  for (const [beerId, summary] of Object.entries(ratingSummaries.value)) {
    const filled = Math.min(5, Math.max(1, Math.round(summary.average)));
    views[Number(beerId)] = {
      stars: '★'.repeat(filled) + '☆'.repeat(5 - filled),
      average: summary.average.toFixed(1),
      countLabel: `${summary.count} ${summary.count === 1 ? 'rating' : 'ratings'}`,
      myRating: summary.myRating,
    };
  }
  return views;
});

function ratingView(beerId: number): RatingView | null {
  return ratingViews.value[beerId] ?? null;
}

function hideBrokenImage(event: Event): void {
  const image = event.currentTarget as HTMLImageElement | null;
  if (image) image.style.visibility = 'hidden';
}

function onEmailInput(): void {
  saveEmail();
  if (emailValid.value && catalogue.value === null && !catalogueLoading.value) {
    void loadCatalogue();
  }
}

onUnmounted(() => window.removeEventListener('resize', onResize));

const pipeCanvas = ref<HTMLCanvasElement | null>(null);

onMounted(() => {
  window.addEventListener('resize', onResize, { passive: true });
  if (emailValid.value) void loadCatalogue();

  const idle =
    window.requestIdleCallback?.bind(window) ??
    ((fn: () => void) => window.setTimeout(fn, 1200));
  const bootBackdrop = () => {
    const canvas = pipeCanvas.value;
    if (!canvas) return;
    // dynamic, so three.js is a chunk loaded after the page rather than part of the page
    idle(() => {
      void import('./pipeScene').then(({ startPipeScene }) => startPipeScene(canvas));
    }, { timeout: 2500 });
  };
  if (document.readyState === 'complete') bootBackdrop();
  else window.addEventListener('load', bootBackdrop, { once: true });
});

const allBeers = computed<CatalogueBeer[]>(() => catalogue.value?.beers ?? []);
const total = computed(() => catalogue.value?.total ?? allBeers.value.length);

interface SearchableBeer {
  beer: CatalogueBeer;
  words: string[];
}

const searchable = computed<SearchableBeer[]>(() =>
  allBeers.value.map((beer) => ({
    beer,
    words: [
      beer.name,
      beer.tagline,
      beer.description,
      beer.first_brewed,
      beer.categories.style.join(' '),
      beer.categories.strength,
      beer.categories.era,
      beer.food_pairing.join(' '),
    ]
      .join(' ')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
  })),
);

/**
 * A query word matches any word in the beer that starts with the same stem, so
 * "spike" finds "spiky" and "hops" finds "hoppy".
 */
function stem(token: string): string {
  let word = token.toLowerCase();
  if (word.length > 3 && word.endsWith('s')) word = word.slice(0, -1);
  if (word.length > 3 && word.endsWith('e')) word = word.slice(0, -1);
  return word;
}

const tokens = computed<string[]>(() => {
  const raw = query.value.trim().toLowerCase();
  if (!raw) return [];
  return [...new Set(raw.split(/\s+/).filter(Boolean))].slice(0, 5);
});

const searchStems = computed<string[]>(() => tokens.value.map(stem));

function wordsMatch(words: string[], stems: string[]): boolean {
  return stems.every((term) => words.some((word) => word.startsWith(term)));
}

function countMatchedWords(words: string[], stems: string[]): number {
  let count = 0;
  for (const term of stems) {
    if (words.some((word) => word.startsWith(term))) count += 1;
  }
  return count;
}

function passesFacets(beer: CatalogueBeer, except?: FacetGroupKey): boolean {
  for (const { key } of FACET_GROUPS) {
    if (key === except) continue;
    const chosen = selections[key].value;
    if (chosen.length === 0) continue;
    const values = beerFacetValues(beer, key);
    if (!values.some((value) => chosen.includes(value))) return false;
  }
  return true;
}

interface SearchOutcome {
  beers: CatalogueBeer[];
  mode: 'all' | 'any' | 'none';
}

const searchResult = computed<SearchOutcome>(() => {
  const stems = searchStems.value;
  const base = searchable.value.filter(({ beer }) => passesFacets(beer));
  if (stems.length === 0) return { beers: base.map(({ beer }) => beer), mode: 'all' };

  const every = base.filter(({ words }) => wordsMatch(words, stems));
  if (every.length > 0) return { beers: every.map(({ beer }) => beer), mode: 'all' };

  const any = base
    .map(({ beer, words }) => ({ beer, matched: countMatchedWords(words, stems) }))
    .filter((item) => item.matched > 0)
    .sort((a, b) => b.matched - a.matched || a.beer.name.localeCompare(b.beer.name))
    .map((item) => item.beer);
  return { beers: any, mode: any.length > 0 ? 'any' : 'none' };
});

const filteredBeers = computed(() => searchResult.value.beers);
const searchFallback = computed(() => tokens.value.length > 0 && searchResult.value.mode === 'any');
const hasFacetFilters = computed(() =>
  FACET_GROUPS.some(({ key }) => selections[key].value.length > 0),
);
const hasFilters = computed(() => query.value.trim().length > 0 || hasFacetFilters.value);

const pageCount = computed(() => Math.max(1, Math.ceil(filteredBeers.value.length / PAGE_SIZE)));
const pagedBeers = computed(() =>
  filteredBeers.value.slice((page.value - 1) * PAGE_SIZE, page.value * PAGE_SIZE),
);
const shownFrom = computed(() =>
  filteredBeers.value.length === 0 ? 0 : (page.value - 1) * PAGE_SIZE + 1,
);
const shownTo = computed(() => Math.min(page.value * PAGE_SIZE, filteredBeers.value.length));

watch([tokens, selectedStyles, selectedStrengths, selectedEras], () => {
  page.value = 1;
});
watch(pageCount, (count) => {
  if (page.value > count) page.value = count;
});

const expandedDescriptions = ref<Set<number>>(new Set());
const longDescriptions = ref<Set<number>>(new Set());

function isDescriptionExpanded(beerId: number): boolean {
  return expandedDescriptions.value.has(beerId);
}

function hasMoreDescription(beerId: number): boolean {
  return longDescriptions.value.has(beerId);
}

/** Arrow keys move the focus round the star radiogroup; choosing still takes a click. */
function moveStarFocus(delta: number): void {
  const current = hoverRating.value ?? ratingValue.value ?? 1;
  const next = Math.min(5, Math.max(1, current + delta));
  hoverRating.value = next;
  void nextTick(() => {
    document.querySelector<HTMLButtonElement>(`[data-testid="star-${next}"]`)?.focus();
  });
}

function toggleDescription(beerId: number): void {
  if (!longDescriptions.value.has(beerId)) return;
  const next = new Set(expandedDescriptions.value);
  if (next.has(beerId)) next.delete(beerId);
  else next.add(beerId);
  expandedDescriptions.value = next;
}

/** A card's description is only offered as expandable when the clamp really hides text. */
function measureClampedDescriptions(): void {
  const found = new Set<number>();
  document.querySelectorAll<HTMLElement>('.beer-desc').forEach((node) => {
    const beerId = Number(node.dataset.beerId);
    if (!Number.isFinite(beerId)) return;
    // an expanded description is not clamped: it stays expandable so it can be collapsed again
    if (
      expandedDescriptions.value.has(beerId) ||
      node.scrollHeight > node.clientHeight + 1
    ) {
      found.add(beerId);
    }
  });
  if (found.size !== longDescriptions.value.size) longDescriptions.value = found;
}

watch(pagedBeers, async () => {
  await nextTick();
  measureClampedDescriptions();
});

let resizeTimer: number | undefined;
function onResize(): void {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(measureClampedDescriptions, 150);
}

function goToPage(next: number): void {
  page.value = Math.min(Math.max(1, next), pageCount.value);
  void nextTick(() => {
    document.querySelector('.beer-list')?.scrollIntoView({ block: 'start' });
  });
}

function toggleFacet(group: FacetGroupKey, value: string): void {
  const list = selections[group];
  list.value = list.value.includes(value)
    ? list.value.filter((item) => item !== value)
    : [...list.value, value];
}

function clearSearch(): void {
  query.value = '';
}

function clearAll(): void {
  query.value = '';
  for (const { key } of FACET_GROUPS) selections[key].value = [];
}

function useToken(term: string): void {
  query.value = term;
}

/** How many beers each value of one group would leave, ignoring that group's own choice. */
function countFacetValues(group: FacetGroupKey): Map<string, number> {
  const stems = searchStems.value;
  let pool = searchable.value.filter(({ beer }) => passesFacets(beer, group));

  if (stems.length > 0) {
    const every = pool.filter(({ words }) => wordsMatch(words, stems));
    pool =
      every.length > 0 ? every : pool.filter(({ words }) => countMatchedWords(words, stems) > 0);
  }

  const counts = new Map<string, number>();
  for (const { beer } of pool) {
    for (const value of beerFacetValues(beer, group)) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  return counts;
}

interface FacetChip {
  value: string;
  count: number;
  active: boolean;
}

interface FacetGroupView {
  key: FacetGroupKey;
  label: string;
  chips: FacetChip[];
}

const facetGroups = computed<FacetGroupView[]>(() =>
  FACET_GROUPS.map(({ key, label }) => {
    const counts = countFacetValues(key);
    const chosen = selections[key].value;
    return {
      key,
      label,
      chips: (catalogue.value?.facets[key] ?? []).map((facet) => ({
        value: facet.value,
        count: counts.get(facet.value) ?? 0,
        active: chosen.includes(facet.value),
      })),
    };
  }),
);

interface ActiveFilterChip {
  key: string;
  testId: string;
  label: string;
  ariaLabel: string;
  remove: () => void;
}

const activeFilters = computed<ActiveFilterChip[]>(() => {
  const chips: ActiveFilterChip[] = [];
  const search = query.value.trim();

  if (search.length > 0) {
    chips.push({
      key: 'search',
      testId: 'filter-chip-search',
      label: `search “${search}”`,
      ariaLabel: `Remove the search for ${search}`,
      remove: clearSearch,
    });
  }

  for (const { key, label } of FACET_GROUPS) {
    for (const value of selections[key].value) {
      chips.push({
        key: `${key}-${value}`,
        testId: `filter-chip-${key}-${value}`,
        label: `${label.toLowerCase()}: ${value}`,
        ariaLabel: `Remove the ${value} ${label.toLowerCase()} filter`,
        remove: () => toggleFacet(key, value),
      });
    }
  }

  return chips;
});

async function openRate(beer: CatalogueBeer): Promise<void> {
  selectedBeer.value = beer;
  ratingValue.value = ratingSummaries.value[beer.id]?.myRating ?? null;
  hoverRating.value = null;
  comments.value = '';
  ratingsSummary.value = null;
  rateDialogOpen.value = true;

  if (!emailValid.value) return;
  try {
    ratingsSummary.value = await getRatings(beer.id, email.value.trim());
  } catch {
    ratingsSummary.value = null;
  }
}

const displayedStars = computed(() => hoverRating.value ?? ratingValue.value ?? 0);

function chooseRating(stars: number): void {
  ratingValue.value = stars;
  hoverRating.value = null;
  void submitRating();
}

function newAverage(ratings: RatingRecord[]): number | null {
  if (ratings.length === 0) return null;
  const sum = ratings.reduce((totalScore, item) => totalScore + item.rating, 0);
  return Math.round((sum / ratings.length) * 100) / 100;
}

async function submitRating(): Promise<void> {
  if (!selectedBeer.value) return;
  if (!emailValid.value) {
    notify('error', 'x-user required', 'Enter a valid email address first.', 4000);
    return;
  }
  if (
    ratingValue.value === null ||
    !Number.isInteger(ratingValue.value) ||
    ratingValue.value < 1 ||
    ratingValue.value > 5
  ) {
    notify('error', 'Invalid rating', 'Click one of the stars to choose a score from 1 to 5.', 4000);
    return;
  }

  submitting.value = true;
  try {
    const record = await postRating(
      selectedBeer.value.id,
      ratingValue.value,
      comments.value,
      email.value.trim(),
    );
    notify('success', 'Rating saved', `${selectedBeer.value.name} rated ${record.rating}/5.`, 3000);
    if (ratingsSummary.value) {
      const ratings = [...ratingsSummary.value.ratings, record];
      ratingsSummary.value = {
        beerId: ratingsSummary.value.beerId,
        count: ratings.length,
        average: newAverage(ratings),
        ratings,
      };
    }
    comments.value = '';
    hoverRating.value = null;
    rateDialogOpen.value = false;
    void loadRatingSummary();
  } catch (error) {
    notify('error', 'Could not save rating', errorMessage(error, 'The request failed.'), 5000);
  } finally {
    submitting.value = false;
  }
}

function maskReviewer(createdBy: string): string {
  return createdBy === email.value.trim() ? 'You' : 'A reviewer';
}
</script>

<template>
  <div class="site">
    <a class="skip-link" href="#catalogue">Skip to the catalogue</a>
    <div class="backdrop" aria-hidden="true">
      <canvas ref="pipeCanvas" class="pipe-canvas"></canvas>
    </div>

    <header class="top">
      <a class="brand" href="/">
        <span class="mark" aria-hidden="true"><BrandMark /></span>
        <span class="brand-text"><b>Vintri-Technologies</b><small>georgefielder.com</small></span>
      </a>
    </header>

    <main>
      <section id="privacy" class="about card" aria-labelledby="about-title">
        <div class="about-head">
          <p class="eyebrow">Vintri Technologies · Staff Software Engineer exercise</p>
          <h1 id="about-title">Beer search, with a memory.</h1>
          <p class="lede">
            A TypeScript Express service over the Punk API v3 beer catalogue — search, browse
            by category, rate a beer, cache what has been computed. A take-home exercise hosted
            for Vintri's evaluation.
          </p>
        </div>

        <div class="about-grid">
          <div>
            <h2>What this is</h2>
            <p>
              A take-home exercise for the <b>Vintri Technologies Staff Software Engineer</b>
              role: an Express + TypeScript API over the Punk API v3 beer catalogue, with
              SQLite ratings, an <code>x-user</code> request log, caching, tests and this
              Vue 3 + PrimeVue front end. Built by George Fielder, 21 December 2026. A
              temporary evaluation site, not a product.
            </p>
          </div>
          <div>
            <h2>How it was created</h2>
            <p>
              Written by George Fielder with AI assistance — the notes say which tools, where
              and what was checked or rejected:
              <a href="/AI-USAGE.pdf" target="_blank" rel="noopener">AI-USAGE.pdf</a>
              (PDF, for people) ·
              <a
                href="https://github.com/georgefielder/vintri-dev-test/blob/main/AI-USAGE.md"
                target="_blank"
                rel="noopener"
                >AI-USAGE.md</a
              >
              (markdown, for computers). Source and commit history:
              <a
                href="https://github.com/georgefielder/vintri-dev-test"
                target="_blank"
                rel="noopener"
                >github.com/georgefielder/vintri-dev-test</a
              >.
            </p>
          </div>
          <div>
            <h2>What is stored</h2>
            <p>
              In your browser: the email you type, in <code>localStorage</code>, so you do not
              retype it. On this server: every API request logs the <code>x-user</code> email,
              method, path, query, IP address, user agent and time; a rating stores the score
              (1–5), optional comments (up to 1000 characters), the email and the time — in
              one SQLite file on the host. Beer thumbnails are fetched by this server from the
              Punk API and resized, so your browser asks this host for them and never a third
              party. No cookies, no analytics, no third-party requests.
            </p>
          </div>
          <div>
            <h2>When to take this down</h2>
            <p>
              This host exists only for one evaluation. Take it down — and make the repository
              private or delete it — when the Vintri evaluation is complete (after the
              technical interview and decision), or on request. If neither happens, take it
              down by <b>31 January 2027</b>. Take-down means: remove the DNS record, the
              systemd service and the Caddy block, delete the SQLite database, then the
              repository.
            </p>
          </div>
        </div>

        <p class="about-foot">
          Contact: <a href="mailto:georgefielder@gmail.com">georgefielder@gmail.com</a> · Last
          updated 21 December 2026.
        </p>
      </section>

      <section id="catalogue" class="card catalogue" aria-labelledby="catalogue-title">
        <div class="card-head">
          <h2 id="catalogue-title">Browse the catalogue</h2>
          <p>
            Search or select one or more categories — the list updates as you type and click.
          </p>
        </div>

        <div class="identity-strip">
          <label for="email">Your email (sent as the <code>x-user</code> header)</label>
          <div class="field-row">
            <InputText
              id="email"
              v-model="email"
              type="email"
              placeholder="you@example.com"
              class="grow"
              aria-describedby="email-help"
              data-testid="email-input"
              @input="onEmailInput"
            />
            <Tag
              :value="emailValid ? 'valid x-user' : 'required'"
              :severity="emailValid ? 'success' : 'warn'"
            />
          </div>
          <small id="email-help" class="hint">
            Kept in this browser so you do not retype it; every API request sends it.
          </small>
        </div>

        <div v-if="!emailValid" class="state-panel notice" role="status" data-testid="email-required">
          <i class="pi pi-info-circle" aria-hidden="true"></i>
          <div>
            <strong>Enter your email above to load the catalogue.</strong>
            <span>
              The middleware requires an <code>x-user</code> header on every API request, so the
              list stays hidden until there is a valid address.
            </span>
          </div>
        </div>

        <div v-else-if="catalogueLoading" class="state-panel" data-testid="loading-state">
          Loading the beer catalogue from Punk API…
        </div>

        <div v-else-if="catalogueError" class="state-panel error-text" role="alert">
          {{ catalogueError }}
          <Button label="Retry" size="small" data-testid="retry-button" @click="loadCatalogue" />
        </div>

        <template v-else-if="catalogue">
          <form class="search-form" role="search" @submit.prevent>
            <InputText
              v-model="query"
              :placeholder="`Search ${total} beers — try “punk stout”`"
              type="search"
              enterkeyhint="search"
              aria-label="Search beers"
              class="grow"
              data-testid="search-input"
            />
            <Button
              type="button"
              label="Clear"
              icon="pi pi-times"
              text
              :class="{ 'is-idle': !query }"
              :disabled="!query"
              data-testid="clear-search"
              @click="clearSearch"
            />
          </form>

          <div class="filters">
            <fieldset v-for="group in facetGroups" :key="group.key" class="facet-group">
              <legend>{{ group.label }}</legend>
              <div class="facet-chips">
                <button
                  v-for="chip in group.chips"
                  :key="chip.value"
                  type="button"
                  class="facet-chip"
                  :class="{ active: chip.active }"
                  :aria-pressed="chip.active"
                  :data-testid="`facet-${group.key}-${chip.value}`"
                  @click="toggleFacet(group.key, chip.value)"
                >
                  {{ chip.value }} <span class="facet-count">({{ chip.count }})</span>
                </button>
              </div>
            </fieldset>
          </div>

          <div class="result-meta">
            <p class="result-count" aria-live="polite" data-testid="result-count">
              <template v-if="filteredBeers.length === 0">No beers</template>
              <template v-else>
                Showing {{ shownFrom }}–{{ shownTo }} of {{ filteredBeers.length }}
                {{ filteredBeers.length === 1 ? 'beer' : 'beers' }}
                <template v-if="filteredBeers.length !== total"> of {{ total }}</template>
              </template>
            </p>
            <div class="result-actions">
              <Tag
                v-if="catalogueCache"
                :value="catalogueCache === 'HIT' ? 'catalogue from cache' : 'catalogue from Punk API'"
                :severity="catalogueCache === 'HIT' ? 'success' : 'secondary'"
                data-testid="cache-tag"
              />
            </div>
          </div>

          <div v-if="hasFilters" class="filter-summary" data-testid="filter-summary">
            <span class="filter-summary-label">Filtering by</span>
            <button
              v-for="chip in activeFilters"
              :key="chip.key"
              type="button"
              class="filter-chip"
              :data-testid="chip.testId"
              :aria-label="chip.ariaLabel"
              @click="chip.remove()"
            >
              {{ chip.label }} <span aria-hidden="true">×</span>
            </button>
            <Button
              label="Clear all"
              icon="pi pi-filter-slash"
              size="small"
              text
              data-testid="clear-all"
              @click="clearAll"
            />
          </div>

          <p v-if="searchFallback" class="fallback-note" data-testid="search-fallback">
            No beer matches all of “{{ query.trim() }}” — showing beers matching any word
            instead. Try:
            <button
              v-for="term in tokens"
              :key="term"
              type="button"
              class="chip"
              @click="useToken(term)"
            >
              {{ term }}
            </button>
          </p>

          <div v-if="filteredBeers.length === 0" class="empty-state" data-testid="empty-state">
            <p>
              No beers match<span v-if="query.trim()"> “{{ query.trim() }}”</span
              ><span v-if="hasFacetFilters"> with these categories</span>.
            </p>
            <Button label="Clear all filters" size="small" @click="clearAll" />
          </div>

          <ul v-else class="beer-list">
            <li v-for="beer in pagedBeers" :key="beer.id" class="beer-item">
              <article class="beer-card">
                <div v-if="beer.imageUrl" class="beer-media">
                  <img
                    class="beer-thumb"
                    :src="beer.imageUrl"
                    alt=""
                    width="48"
                    height="187"
                    loading="lazy"
                    decoding="async"
                    @error="hideBrokenImage"
                  />
                </div>
                <div class="beer-body">
                  <header class="beer-head">
                    <div>
                      <h3>{{ beer.name }}</h3>
                      <p class="beer-meta">
                        #{{ beer.id }} · first brewed {{ beer.first_brewed || '—'
                        }}<template v-if="beer.abv !== null"> · {{ beer.abv }}% ABV</template>
                      </p>
                    </div>
                    <Button
                      label="Rate"
                      icon="pi pi-star"
                      size="small"
                      outlined
                      :data-testid="'rate-' + beer.id"
                      @click="openRate(beer)"
                    />
                  </header>
                  <p class="beer-rating" :data-testid="'beer-rating-' + beer.id">
                    <template v-if="ratingView(beer.id)">
                      <span class="stars" aria-hidden="true">{{ ratingView(beer.id)?.stars }}</span>
                      <b>{{ ratingView(beer.id)?.average }}</b>
                      <span>from {{ ratingView(beer.id)?.countLabel }}</span>
                      <span v-if="ratingView(beer.id)?.myRating !== null" class="my-rating">
                        · you rated {{ ratingView(beer.id)?.myRating }}/5
                      </span>
                    </template>
                    <template v-else>No ratings yet</template>
                  </p>
                  <p v-if="beer.tagline" class="beer-tagline">{{ beer.tagline }}</p>
                  <p
                    class="beer-desc"
                    :class="{ 'beer-desc-clamped': !isDescriptionExpanded(beer.id) }"
                    :data-beer-id="beer.id"
                    @click="toggleDescription(beer.id)"
                  >
                    {{ beer.description }}
                  </p>
                  <button
                    v-if="hasMoreDescription(beer.id)"
                    type="button"
                    class="read-more"
                    :data-testid="'read-more-' + beer.id"
                    :aria-expanded="isDescriptionExpanded(beer.id)"
                    @click="toggleDescription(beer.id)"
                  >
                    {{ isDescriptionExpanded(beer.id) ? 'Show less' : 'Read more' }}
                  </button>
                  <div class="tag-row" role="group" aria-label="Categories">
                    <Tag
                      v-for="style in beer.categories.style"
                      :key="style"
                      :value="style"
                      severity="warn"
                    />
                    <Tag :value="beer.categories.strength" severity="secondary" />
                    <Tag :value="beer.categories.era" severity="secondary" />
                  </div>
                  <details v-if="beer.food_pairing.length" class="pairing-details">
                    <summary>Food pairing ({{ beer.food_pairing.length }})</summary>
                    <ul>
                      <li v-for="pair in beer.food_pairing" :key="pair">{{ pair }}</li>
                    </ul>
                  </details>
                </div>
              </article>
            </li>
          </ul>

          <nav v-if="pageCount > 1" class="pager" aria-label="Catalogue pages">
            <Button
              icon="pi pi-angle-double-left"
              text
              size="small"
              aria-label="First page"
              :disabled="page === 1"
              @click="goToPage(1)"
            />
            <Button
              icon="pi pi-angle-left"
              text
              size="small"
              aria-label="Previous page"
              :disabled="page === 1"
              @click="goToPage(page - 1)"
            />
            <span class="pager-text">Page {{ page }} of {{ pageCount }}</span>
            <Button
              icon="pi pi-angle-right"
              text
              size="small"
              aria-label="Next page"
              :disabled="page === pageCount"
              @click="goToPage(page + 1)"
            />
            <Button
              icon="pi pi-angle-double-right"
              text
              size="small"
              aria-label="Last page"
              :disabled="page === pageCount"
              @click="goToPage(pageCount)"
            />
          </nav>
        </template>
      </section>
    </main>

    <footer class="site-footer">
      <div class="footer-brand">
        <span class="mark" aria-hidden="true"><BrandMark /></span>
        <span>
          <b>Vintri-Technologies</b> ·
          <a href="https://georgefielder.com/" rel="noopener">georgefielder.com</a>
        </span>
      </div>
      <p class="footer-links">
        <a href="https://github.com/georgefielder/vintri-dev-test" rel="noopener"
          >github.com/georgefielder/vintri-dev-test</a
        >
        · <a href="#privacy">About &amp; privacy</a>
      </p>
      <p class="footer-copy">© 2026 vintri-technologies.georgefielder.com. All rights reserved.</p>
    </footer>

    <Dialog
      v-model:visible="rateDialogOpen"
      modal
      :draggable="false"
      :header="selectedBeer ? `Rate ${selectedBeer.name}` : 'Rate a beer'"
      :style="{ width: 'min(34rem, 92vw)' }"
    >
      <div v-if="selectedBeer" class="rate-form">
        <div class="field">
          <span id="rating-label" class="field-label">Your rating</span>
          <div
            class="star-input"
            role="radiogroup"
            aria-labelledby="rating-label"
            data-testid="star-input"
          >
            <button
              v-for="star in 5"
              :key="star"
              type="button"
              class="star-button"
              :class="{ lit: star <= displayedStars }"
              role="radio"
              :aria-checked="ratingValue === star"
              :aria-label="`${star} star${star === 1 ? '' : 's'}`"
              :tabindex="star === (ratingValue || 1) ? 0 : -1"
              :disabled="submitting"
              :data-testid="'star-' + star"
              @mouseenter="hoverRating = star"
              @mouseleave="hoverRating = null"
              @focus="hoverRating = star"
              @blur="hoverRating = null"
              @keydown.left.prevent="moveStarFocus(-1)"
              @keydown.right.prevent="moveStarFocus(1)"
              @click="chooseRating(star)"
            >
              <span aria-hidden="true">★</span>
            </button>
            <span class="star-text" data-testid="star-text">
              {{ displayedStars ? `${displayedStars} of 5` : 'Tap a star to rate' }}
            </span>
          </div>
          <small class="hint">
            Hover or tap a star to preview — picking one saves your rating straight away.
          </small>
        </div>
        <div class="field">
          <label for="comments">Comments</label>
          <Textarea
            id="comments"
            v-model="comments"
            rows="3"
            maxlength="1000"
            auto-resize
            placeholder="Optional — 1000 characters max"
          />
        </div>
        <div v-if="ratingsSummary" class="ratings-preview">
          <p>
            <b>{{ ratingsSummary.count }}</b>
            rating<span v-if="ratingsSummary.count !== 1">s</span>
            <template v-if="ratingsSummary.average !== null">
              · average {{ ratingsSummary.average }}
            </template>
          </p>
          <ul v-if="ratingsSummary.ratings.length">
            <li v-for="rating in ratingsSummary.ratings" :key="rating.id">
              <span class="stars" aria-hidden="true"
                >{{ '★'.repeat(rating.rating)
                }}<span class="dim">{{ '★'.repeat(5 - rating.rating) }}</span></span
              >
              <span class="visually-hidden">{{ rating.rating }} out of 5</span>
              <span v-if="rating.comments" class="comment">{{ rating.comments }}</span>
              <small>{{ maskReviewer(rating.createdBy) }}</small>
            </li>
          </ul>
        </div>
      </div>
      <template #footer>
        <Button label="Cancel" text @click="rateDialogOpen = false" />
        <Button
          label="Save rating"
          icon="pi pi-check"
          :loading="submitting"
          :disabled="ratingValue === null"
          data-testid="submit-rating"
          @click="submitRating"
        />
      </template>
    </Dialog>

    <Toast position="bottom-right" />
  </div>
</template>
