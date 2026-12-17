import { handlers } from "@/server/auth";
import { boundedAuthPost } from "@/server/http/boundedAuthPost";

export const { GET } = handlers;

/** Auth.js, behind a body ceiling it does not enforce itself. */
export const POST = boundedAuthPost(handlers.POST);
