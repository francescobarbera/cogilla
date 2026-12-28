/** The people named in the footer. The email is public: it ends up in the bundle and behind the name as a mailto link.
 *  With an empty email the name is shown as plain text. */
export interface Creator { name: string; email: string }

export const CREATORS: readonly Creator[] = [
  { name: "Stefano Lupicano", email: "lupicanos@googlemail.com" },
  { name: "Francesco Barbera", email: "francesco@barbera.me" }
];
