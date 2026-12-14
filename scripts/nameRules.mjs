// What a file or folder may be called, shared by both name gates and the scaffolder.
export const CAMEL_NAME = /^[a-z][A-Za-z0-9]*$/;
export const BANNED_NAMES = new Set(["utils", "helpers", "common", "misc"]);
