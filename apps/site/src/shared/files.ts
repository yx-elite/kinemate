// Gets a file. A browser counts "not found" as an answer too, so each one is checked here.
async function found(file: string) {
  const answer = await fetch(file);
  if (!answer.ok) throw new Error(`${file} is not there.`);
  return answer;
}
export const blobOf = async (file: string) => (await found(file)).blob();
export const jsonOf = async <T>(file: string): Promise<T> => (await found(file)).json();
