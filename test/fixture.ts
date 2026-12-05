// Real projects from an MPC Live III (firmware 3.10.1.12), checked in as test data.
export const fixture = (name: string): string => new URL(`./fixtures/${name}.xpj`, import.meta.url).pathname;
