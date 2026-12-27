/** `?local` before the hash plays in the tabs of one browser, without any network. */
export const isLocal = new URLSearchParams(window.location.search).has('local')
