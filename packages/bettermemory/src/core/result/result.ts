/* oxlint-disable bettermemory/one-value-export-per-file -- Result and its four constructors are one module */
export type Result<T, E> =
  | { readonly _resultBrand: true; readonly ok: true; readonly value: T }
  | { readonly _resultBrand: true; readonly ok: false; readonly error: E };

export const ok = <T>(value: T): Result<T, never> => ({
  _resultBrand: true,
  ok: true,
  value,
});

export const err = <E>(error: E): Result<never, E> => ({
  _resultBrand: true,
  ok: false,
  error,
});

export const fromPromise = async <T, E>(
  promise: Promise<T>,
  onErr: (cause: unknown) => E,
): Promise<Result<T, E>> => {
  // oxlint-disable-next-line bettermemory/no-try -- the one place a rejected promise becomes a Result
  try {
    return ok(await promise);
  } catch (cause) {
    return err(onErr(cause));
  }
};

export const fromThrowable = <T, E>(
  run: () => T,
  onErr: (cause: unknown) => E,
): Result<T, E> => {
  // oxlint-disable-next-line bettermemory/no-try -- the one place a throw becomes a Result
  try {
    return ok(run());
  } catch (cause) {
    return err(onErr(cause));
  }
};
