/** Per-device conveniences for fast entry: recent games, favorite categories, recent opponents. */
const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };

export const recentGames = () => read<string[]>("sb-recent-games", []);
export const pushRecentGame = (id: string) => write("sb-recent-games", [id, ...recentGames().filter((g) => g !== id)].slice(0, 6));
export const favoriteCategories = () => read<string[]>("sb-fav-categories", []);
export const toggleFavoriteCategory = (id: string) => {
  const f = favoriteCategories();
  write("sb-fav-categories", f.includes(id) ? f.filter((x) => x !== id) : [id, ...f]);
};
export const lastGroup = (categoryId: string) => read<string[]>(`sb-group-${categoryId}`, []);
export const saveGroup = (categoryId: string, ids: string[]) => write(`sb-group-${categoryId}`, ids);
export const recentOpponents = () => read<string[]>("sb-recent-opponents", []);
export const pushOpponents = (ids: string[]) => write("sb-recent-opponents", [...ids, ...recentOpponents().filter((x) => !ids.includes(x))].slice(0, 12));
