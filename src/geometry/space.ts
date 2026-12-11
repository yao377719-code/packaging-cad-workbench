// The dimensions are valid, but this particular folded structure cannot fit.
export class LinerSpaceError extends Error {}

export function buildIfItFits<T>(build: () => T): T | undefined {
  try {
    return build()
  } catch (error) {
    if (!(error instanceof LinerSpaceError)) throw error
  }
}
