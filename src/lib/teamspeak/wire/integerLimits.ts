export const MAX_U64 = 2n ** 64n - 1n;

export const isU16 = (value: number) => Number.isInteger(value) && value >= 0 && value <= 0xffff;
