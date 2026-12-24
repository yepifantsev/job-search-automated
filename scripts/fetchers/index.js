import { fetchGreenhouseJobs } from './greenhouse.fetcher.js';
import { fetchLeverJobs } from './lever.fetcher.js';
import { fetchAshbyJobs } from './ashby.fetcher.js';
import { fetchHimalayasJobs } from './himalayas.fetcher.js';
import { fetchRemotiveJobs } from './remotive.fetcher.js';
import { fetchWorkdayJobs } from './workday.fetcher.js';
import { fetchHnJobs } from './hn.fetcher.js';
import { fetchBambooHrJobs } from './bamboohr.fetcher.js';
import { fetchTeamtailorJobs } from './teamtailor.fetcher.js';

const FETCHERS = {
  greenhouse: fetchGreenhouseJobs,
  lever: fetchLeverJobs,
  ashby: fetchAshbyJobs,
  himalayas: fetchHimalayasJobs,
  remotive: fetchRemotiveJobs,
  workday: fetchWorkdayJobs,
  hn: fetchHnJobs,
  bamboohr: fetchBambooHrJobs,
  teamtailor: fetchTeamtailorJobs,
};

export async function fetchBoardJobs(ats, slug, fetchFn = fetch, options = {}) {
  const fetcher = FETCHERS[ats];
  if (!fetcher) {
    console.warn(`Unknown ATS provider: ${ats}`);
    return [];
  }

  try {
    return await fetcher(slug, fetchFn, options);
  } catch (err) {
    console.error(`Error fetching ${ats}/${slug}:`, err.message);
    return [];
  }
}
