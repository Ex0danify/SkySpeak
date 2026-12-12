/** Renames the own client and, once the server took the name, hands it on so the next join starts with it. */
export function useNicknameChange(options: {
  setNickname: (nickname: string) => Promise<void>;
  rememberNickname: (nickname: string) => void;
}) {
  return async function changeNickname(nickname: string): Promise<void> {
    await options.setNickname(nickname);
    options.rememberNickname(nickname);
  };
}
