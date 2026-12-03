export type Result<T, E> =
  | { readonly _resultBrand: true; readonly ok: true; readonly value: T }
  | { readonly _resultBrand: true; readonly ok: false; readonly error: E };
export const getThing = (): Result<number, string> => ({
  _resultBrand: true,
  ok: true,
  value: 1,
});
export const getThingAsync = async (): Promise<Result<number, string>> =>
  getThing();
