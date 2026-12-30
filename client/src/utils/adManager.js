const sources = {
  popunder: 'https://abscloud.org/1/8ece25e984bc376f715160c82f482e47',
  social: 'https://bauval.org/14/003fb4c7c004c62717744ad004e17c78',
};

export function isPublicAdRoute(path) {
  return /^\/(?:$|(?:library|donghua|movies|movie|watch|ongoing|completed|search)(?:\/|$))/i.test(path);
}

// Retained provider placement identifiers; top-level scripts are disabled
// until the provider offers a navigation-safe isolated integration.
export const globalAdSources = Object.freeze(sources);
