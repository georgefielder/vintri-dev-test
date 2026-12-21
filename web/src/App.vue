<script setup lang="ts">
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Dialog from 'primevue/dialog';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import Toast from 'primevue/toast';
import { useToast } from 'primevue/usetoast';
import BrandMark from './components/BrandMark.vue';
import {
  fetchRatings as getRatings,
  searchBeers,
  submitRating as postRating,
} from './api';
import type { BeerSummary, RatingsResponse, RatingRecord } from './types';

const STORAGE_KEY = 'vintri-dev-test-x-user';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

const toast = useToast();

const storedEmail =
  typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) ?? '' : '';
const email = ref(storedEmail);
const query = ref('');
const beers = ref<BeerSummary[]>([]);
const searchedFor = ref('');
const cacheHeader = ref<string | null>(null);
const loading = ref(false);
const hasSearched = ref(false);
const errorMessage = ref('');

const rateDialogOpen = ref(false);
const selectedBeer = ref<BeerSummary | null>(null);
const ratingValue = ref<number | null>(3);
const comments = ref('');
const submitting = ref(false);
const ratingsSummary = ref<RatingsResponse | null>(null);

const emailValid = computed(() => EMAIL_PATTERN.test(email.value.trim()));
const cacheLabel = computed(() => {
  if (!cacheHeader.value) return '';
  return cacheHeader.value === 'HIT' ? 'served from cache' : 'fetched from Punk API';
});
const cacheSeverity = computed(() =>
  cacheHeader.value === 'HIT' ? ('success' as const) : ('secondary' as const),
);

function saveEmail(): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, email.value);
  }
}

function useTerm(term: string): void {
  query.value = term;
  void search();
}

async function search(): Promise<void> {
  errorMessage.value = '';
  const name = query.value.trim();
  if (!emailValid.value) {
    errorMessage.value = 'Enter a valid email first — it is sent as the x-user header.';
    return;
  }
  if (!name) {
    errorMessage.value = 'Type a beer name to search for.';
    return;
  }

  loading.value = true;
  try {
    const result = await searchBeers(name, email.value.trim());
    beers.value = result.beers;
    cacheHeader.value = result.cache;
    searchedFor.value = name;
    hasSearched.value = true;
  } catch (error) {
    beers.value = [];
    setError(error);
    hasSearched.value = true;
    searchedFor.value = name;
  } finally {
    loading.value = false;
  }
}

function setError(error: unknown): void {
  errorMessage.value = error instanceof Error ? error.message : 'The request failed.';
}

async function openRate(beer: BeerSummary): Promise<void> {
  selectedBeer.value = beer;
  ratingValue.value = 3;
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

function newAverage(ratings: RatingRecord[]): number | null {
  if (ratings.length === 0) return null;
  const sum = ratings.reduce((total, item) => total + item.rating, 0);
  return Math.round((sum / ratings.length) * 100) / 100;
}

async function submitRating(): Promise<void> {
  if (!selectedBeer.value) return;
  if (!emailValid.value) {
    toast.add({
      severity: 'error',
      summary: 'x-user required',
      detail: 'Enter a valid email address first.',
      life: 4000,
    });
    return;
  }
  if (
    ratingValue.value === null ||
    !Number.isInteger(ratingValue.value) ||
    ratingValue.value < 1 ||
    ratingValue.value > 5
  ) {
    toast.add({
      severity: 'error',
      summary: 'Invalid rating',
      detail: 'Choose a whole number from 1 to 5.',
      life: 4000,
    });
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
    toast.add({
      severity: 'success',
      summary: 'Rating saved',
      detail: `${selectedBeer.value.name} rated ${record.rating}/5.`,
      life: 3000,
    });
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
    rateDialogOpen.value = false;
  } catch (error) {
    toast.add({
      severity: 'error',
      summary: 'Could not save rating',
      detail: error instanceof Error ? error.message : 'The request failed.',
      life: 5000,
    });
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div class="site">
    <header class="top">
      <a class="brand" href="/">
        <span class="mark" aria-hidden="true"><BrandMark /></span>
        <span class="brand-text"><b>k7m3x9q2</b><small>georgefielder.com</small></span>
      </a>
    </header>

    <main>
      <section class="hero">
        <p class="eyebrow">Punk API v3 · Express · TypeScript</p>
        <h1>Beer search, with a memory.</h1>
        <p class="lede">
          Search BrewDog's DIY Dog catalogue through a cached REST endpoint, then rate a beer —
          validated against the real catalogue and stored in SQLite. Every request carries an
          <code>x-user</code> email and is logged.
        </p>
      </section>

      <section class="card identity" aria-labelledby="identity-title">
        <div class="card-head">
          <h2 id="identity-title">Identify yourself</h2>
          <p>
            Every API request sends this address in the <code>x-user</code> header. It becomes
            the author of any rating and the user on the request log. It is kept in this
            browser only.
          </p>
        </div>
        <div class="field-row">
          <InputText
            id="email"
            v-model="email"
            type="email"
            placeholder="you@example.com"
            class="grow"
            aria-describedby="email-help"
            @input="saveEmail"
          />
          <Tag
            :value="emailValid ? 'valid x-user' : 'required'"
            :severity="emailValid ? 'success' : 'warn'"
          />
        </div>
        <small id="email-help" class="hint">
          The format check mirrors the middleware: <code>local@domain.tld</code>.
        </small>
      </section>

      <section class="card search" aria-labelledby="search-title">
        <div class="card-head">
          <h2 id="search-title">Search the catalogue</h2>
          <p>
            Try
            <button class="chip" type="button" @click="useTerm('punk')">punk</button>
            <button class="chip" type="button" @click="useTerm('ipa')">ipa</button>
            <button class="chip" type="button" @click="useTerm('stout')">stout</button>
          </p>
        </div>

        <form class="search-form" @submit.prevent="search">
          <InputText
            v-model="query"
            placeholder="Beer name, e.g. punk"
            aria-label="Beer name"
            class="grow"
            data-testid="search-input"
          />
          <Button
            type="submit"
            label="Search"
            icon="pi pi-search"
            :loading="loading"
            data-testid="search-button"
          />
        </form>

        <p v-if="errorMessage" class="error-text" role="alert">{{ errorMessage }}</p>

        <div v-if="hasSearched && !errorMessage" class="result-meta" data-testid="result-meta">
          <span data-testid="result-count">
            {{ beers.length }} {{ beers.length === 1 ? 'beer' : 'beers' }} for
            “{{ searchedFor }}”
          </span>
          <Tag
            v-if="cacheHeader"
            :value="cacheLabel"
            :severity="cacheSeverity"
            data-testid="cache-tag"
          />
        </div>

        <DataTable
          v-if="beers.length"
          :value="beers"
          data-key="id"
          striped-rows
          responsive-layout="scroll"
          class="beer-table"
        >
          <Column header="Beer">
            <template #body="{ data }">
              <div class="beer-name">
                <b>{{ data.name }}</b>
                <span>id {{ data.id }} · first brewed {{ data.first_brewed }}</span>
              </div>
            </template>
          </Column>
          <Column header="Description">
            <template #body="{ data }">
              <p class="desc">{{ data.description }}</p>
            </template>
          </Column>
          <Column header="Food pairing">
            <template #body="{ data }">
              <ul class="pairing">
                <li v-for="pair in data.food_pairing" :key="pair">{{ pair }}</li>
              </ul>
            </template>
          </Column>
          <Column>
            <template #body="{ data }">
              <Button
                label="Rate"
                icon="pi pi-star"
                size="small"
                outlined
                :data-testid="'rate-' + data.id"
                @click="openRate(data)"
              />
            </template>
          </Column>
        </DataTable>

        <p v-else-if="hasSearched && !errorMessage" class="empty-state">
          No beers matched that name. The Punk API returns an empty list for unknown terms, and
          that empty answer is cached too.
        </p>
      </section>

      <section id="privacy" class="card privacy" aria-labelledby="privacy-title">
        <div class="card-head">
          <h2 id="privacy-title">Privacy</h2>
        </div>
        <p>
          This is a temporary private evaluation site for the Vintri Technologies Staff
          Software Engineer exercise. It carries no analytics and no tracking: no Google
          Analytics, no Search Console, no cookies and no third-party requests.
        </p>
        <p>
          What it stores: the email you type (sent as the <code>x-user</code> header) in this
          browser's <code>localStorage</code>; and on the server the request method, path,
          query string, IP address, user agent and time, plus any rating and comments you
          submit. The server data lives in a local SQLite database on the deployment host and
          is used only for this exercise; it is removed when the site is taken down.
        </p>
        <p>
          Contact: <a href="mailto:georgefielder@gmail.com">georgefielder@gmail.com</a> · Last
          updated 21 December 2026.
        </p>
      </section>
    </main>

    <footer class="site-footer">
      <div class="footer-brand">
        <span class="mark" aria-hidden="true"><BrandMark /></span>
        <span>
          <b>k7m3x9q2</b> ·
          <a href="https://georgefielder.com/" rel="noopener">georgefielder.com</a>
        </span>
      </div>
      <p class="footer-links">
        <a href="https://nodejavascript.com/" rel="noopener">nodejavascript.com</a> ·
        <a href="#privacy">Privacy</a>
      </p>
      <p class="footer-copy">© 2026 k7m3x9q2.georgefielder.com. All rights reserved.</p>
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
          <label for="rating">Rating (1–5)</label>
          <InputNumber
            input-id="rating"
            v-model="ratingValue"
            :min="1"
            :max="5"
            :step="1"
            show-buttons
          />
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
              <span v-if="rating.comments" class="comment">{{ rating.comments }}</span>
              <small>{{ rating.createdBy }}</small>
            </li>
          </ul>
        </div>
      </div>
      <template #footer>
        <Button label="Cancel" text @click="rateDialogOpen = false" />
        <Button
          label="Submit rating"
          icon="pi pi-check"
          :loading="submitting"
          data-testid="submit-rating"
          @click="submitRating"
        />
      </template>
    </Dialog>

    <Toast position="bottom-right" />
  </div>
</template>
