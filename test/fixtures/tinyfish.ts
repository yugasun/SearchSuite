export const tinyfishResponse = {
  query: 'example',
  results: [
    { position: 1, title: 'Example', url: 'https://example.com/article', snippet: 'Example snippet', date: '2026-01-01', site_name: 'example.com' },
    { position: 2, title: '', url: 'https://example.org/' },
    { position: 3, title: 'Invalid URL', url: 'not-a-url' },
  ],
  total_results: 3,
  page: 0,
}

export const tinyfishFetchResponse = {
  results: [{ url: 'https://example.com/article', final_url: 'https://example.com/article', title: 'Article', text: '# Article' }],
  errors: [],
}
