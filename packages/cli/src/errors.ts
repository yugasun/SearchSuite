export type OutputFormat = 'json' | 'text'

/** Invalid command-line input or local configuration; mapped to exit status 2. */
export class CliUsageError extends Error {}
