import { API_BASE, IMG_BASE, requests } from '../data/requests.js'

// Public TMDB key baked in at build/deploy time so users need no setup.
// VITE_TMDB_API_KEY and the in-app Settings page can override it.
const BUILT_IN_TMDB_API_KEY = '18f62ff5a3f8af9b581bda514dd9dfd6'

let tmdbApiKey = import.meta.env.VITE_TMDB_API_KEY?.trim() || BUILT_IN_TMDB_API_KEY

export const setTmdbApiKey = (value) => {
  tmdbApiKey = String(value || '').trim()
}

export const getTmdbApiKey = () => tmdbApiKey
export const hasApiKey = () => Boolean(tmdbApiKey)

export const POSTER_PLACEHOLDER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="750"><rect width="100%" height="100%" fill="#1c1c1c"/><g fill="#e50914" transform="translate(250,375)"><rect x="-34" y="-22" width="12" height="44" rx="2"/><rect x="-14" y="-14" width="12" height="36" rx="2"/><rect x="6" y="-26" width="12" height="52" rx="2"/><rect x="26" y="-8" width="12" height="34" rx="2"/></g><text x="0" y="488" font-family="sans-serif" font-size="34" fill="#4a4a4a" text-anchor="middle">StreamBox</text></svg>`
  )

export const backdropUrl = (path) =>
  path ? `${IMG_BASE}/w1280${path}` : null
export const originalBackdropUrl = (path) =>
  path ? `${IMG_BASE}/original${path}` : null
export const posterUrl = (path, size = 'w500') =>
  path ? `${IMG_BASE}/${size}${path}` : POSTER_PLACEHOLDER
export const stillUrl = (path, size = 'w500') =>
  path ? `${IMG_BASE}/${size}${path}` : null

export const videosPath = (mediaType, id) =>
  `${mediaType === 'tv' ? '/tv' : '/movie'}/${id}/videos`

async function request(path, params = {}) {
  const url = new URL(`${API_BASE}${path}`)
  url.searchParams.set('api_key', tmdbApiKey)
  url.searchParams.set('language', 'en-US')
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, value)
    }
  })
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`TMDB request failed (${res.status})`)
  }
  return res.json()
}

export async function validateTmdbApiKey(value) {
  const key = String(value || '').trim()
  if (!key) return false

  const url = new URL(`${API_BASE}/configuration`)
  url.searchParams.set('api_key', key)
  const res = await fetch(url)
  return res.ok
}

// TMDB refuses page numbers above 500 regardless of total_pages.
const TMDB_MAX_PAGE = 500

// Unrated titles (vote_average 0) have no provider streams — drop them
// from browse surfaces. Search opts in via includeUnrated.
const filterRated = (results, includeUnrated) =>
  includeUnrated ? results || [] : (results || []).filter((item) => (item.vote_average || 0) > 0)

export const api = {
  list: (path, params, { includeUnrated = false } = {}) =>
    request(path, params).then((r) => filterRated(r.results, includeUnrated)),
  // Paged variant for infinite scrolling: also reports whether another page exists.
  page: (path, page = 1, params, { includeUnrated = false } = {}) =>
    request(path, { ...params, page }).then((r) => {
      const totalPages = Math.min(r.total_pages || 1, TMDB_MAX_PAGE)
      return {
        results: filterRated(r.results, includeUnrated),
        hasMore: (r.page || page) < totalPages,
      }
    }),
  genres: () =>
    Promise.all([request(requests.genresMovie), request(requests.genresTv)]).then(
      ([movieGenres, tvGenres]) => {
        const map = new Map()
        ;[...movieGenres.genres, ...tvGenres.genres].forEach((g) => map.set(g.id, g.name))
        return map
      }
    ),
  detail: (mediaType, id) => request(`${mediaType === 'tv' ? '/tv' : '/movie'}/${id}`),
  images: (mediaType, id) => request(`${mediaType === 'tv' ? '/tv' : '/movie'}/${id}/images`, { include_image_language: 'en,null' }),
  season: (id, seasonNumber) => request(`/tv/${id}/season/${seasonNumber}`),
  credits: (mediaType, id) => request(`${mediaType === 'tv' ? '/tv' : '/movie'}/${id}/credits`),
  videos: async (mediaType, id) => {
    const data = await request(videosPath(mediaType, id))
    const list = data.results || []
    const trailer =
      list.find(
        (v) =>
          v.site === 'YouTube' &&
          v.official &&
          ['Trailer', 'Teaser'].includes(v.type)
      ) ||
      list.find((v) => v.site === 'YouTube' && v.type === 'Trailer') ||
      list.find((v) => v.site === 'YouTube')
    return trailer ? `https://www.youtube.com/embed/${trailer.key}?autoplay=1` : null
  },
}
