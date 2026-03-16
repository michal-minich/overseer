export type CoordinatorResult<T> =
  | {
      ok: true;
      value: T;
    }
  | {
      ok: false;
      statusCode: number;
      message: string;
    };

export function ok<T>(value: T): CoordinatorResult<T> {
  return {
    ok: true,
    value,
  };
}

export function fail<T>(statusCode: number, message: string): CoordinatorResult<T> {
  return {
    ok: false,
    statusCode,
    message,
  };
}
