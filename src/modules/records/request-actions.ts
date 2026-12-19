/** Open is for everyone who can view the list, including the person who logged the request. Release shows only on a ready request and only for who may release; for the person who logged it, it shows switched off. */
export function requestActions(status: string, canRelease: boolean): { open: true; release: boolean } {
  return { open: true, release: status === "ready" && canRelease }
}
