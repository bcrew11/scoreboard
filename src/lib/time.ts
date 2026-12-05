import { cache } from "react";

/** The time this request is being rendered, shared by every component in the request. */
export const requestNow = cache(() => Date.now());
