import { storage } from "@/src/utils/storage";

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

export const AUTH_TOKEN_KEY = "pv_session_token";

async function authHeaders(): Promise<Record<string, string>> {
  const token = await storage.secureGet<string>(AUTH_TOKEN_KEY, "");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function req<T = any>(
  path: string,
  init: RequestInit & { auth?: boolean } = {},
): Promise<T> {
  const { auth = true, ...rest } = init;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(rest.headers as Record<string, string> | undefined),
  };
  if (auth) {
    Object.assign(headers, await authHeaders());
  }
  const res = await fetch(`${BACKEND_URL}${path}`, { ...rest, headers });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const j = await res.json();
      msg = j.detail || msg;
    } catch {}
    const err: any = new Error(msg);
    err.status = res.status;
    throw err;
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : {}) as T;
}

// Auth
export const exchangeSession = (session_id: string) =>
  req<{ session_token: string; user: any }>("/api/auth/session", {
    method: "POST",
    body: JSON.stringify({ session_id }),
    auth: false,
  });
export const googleLogin = (id_token: string) =>
  req<{ session_token: string; user: any }>("/api/auth/google", {
    method: "POST",
    body: JSON.stringify({ id_token }),
    auth: false,
  });
export const appleLogin = (identity_token: string, name?: string, email?: string) =>
  req<{ session_token: string; user: any }>("/api/auth/apple", {
    method: "POST",
    body: JSON.stringify({ identity_token, name, email }),
    auth: false,
  });
export const deleteAccount = () => req<{ status: string }>("/api/auth/account", { method: "DELETE" });
export const reportContent = (target_type: string, target_id: string, reason?: string) =>
  req<{ status: string }>("/api/reports", { method: "POST", body: JSON.stringify({ target_type, target_id, reason }) });
export const blockUser = (userId: string) => req<any>(`/api/users/${userId}/block`, { method: "POST" });
export const unblockUser = (userId: string) => req<any>(`/api/users/${userId}/block`, { method: "DELETE" });
export const getSupport = () => req<{ email: string | null }>("/api/support", { auth: false });
export const getBlocks = () => req<{ blocks: { user_id: string; user: any }[] }>("/api/blocks");
export const adminMe = () => req<{ is_admin: boolean; open_reports: number }>("/api/admin/me");
export const adminReports = (status: "open" | "resolved") =>
  req<{ reports: any[] }>(`/api/admin/reports?status=${status}`);
export const adminResolve = (reportId: string, action: "remove" | "ban" | "dismiss") =>
  req<any>(`/api/admin/reports/${reportId}/resolve`, { method: "POST", body: JSON.stringify({ action }) });
export const registerEmail = (email: string, password: string, name?: string) =>
  req<{ status: string; email: string }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, password, name }),
    auth: false,
  });
export const verifyEmail = (email: string, code: string) =>
  req<{ session_token: string; user: any }>("/api/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ email, code }),
    auth: false,
  });
export const resendVerification = (email: string) =>
  req<{ status: string }>("/api/auth/resend-verification", {
    method: "POST",
    body: JSON.stringify({ email }),
    auth: false,
  });
export const loginEmail = (email: string, password: string) =>
  req<{ session_token: string; user: any }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
    auth: false,
  });
export const forgotPassword = (email: string) =>
  req<{ status: string }>("/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
    auth: false,
  });
export const resetPassword = (
  email: string,
  code: string,
  new_password: string,
) =>
  req<{ status: string }>("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ email, code, new_password }),
    auth: false,
  });
export const me = () => req("/api/auth/me");
export const logout = () => req("/api/auth/logout", { method: "POST" });

// Cards
export const listSets = () => req<{ sets: any[] }>("/api/sets", { auth: false });
export const searchCards = (q?: string, set_id?: string) => {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (set_id) params.set("set_id", set_id);
  return req<{ cards: any[] }>(`/api/cards/search?${params.toString()}`, { auth: false });
};
export const getCard = (id: string) => req<any>(`/api/cards/${id}`, { auth: false });
export const getCardHistory = (id: string, days = 30) =>
  req<{ history: any[] }>(`/api/cards/${id}/history?days=${days}`, { auth: false });

// Scan
export const scan = (image_base64: string) =>
  req<any>("/api/scan", { method: "POST", body: JSON.stringify({ image_base64 }) });
export const scanBox = (image_base64: string) =>
  req<any>("/api/scan/box", { method: "POST", body: JSON.stringify({ image_base64 }) });
export const scanBulk = (images: string[]) =>
  req<{ results: any[] }>("/api/scan/bulk", {
    method: "POST",
    body: JSON.stringify({ images }),
  });

// Collection
export const getCollection = () => req<any>("/api/collection");
export const addToCollection = (b: any) =>
  req<any>("/api/collection", { method: "POST", body: JSON.stringify(b) });
export const updateCollection = (id: string, b: any) =>
  req<any>(`/api/collection/${id}`, { method: "PATCH", body: JSON.stringify(b) });
export const deleteCollectionEntry = (id: string) =>
  req<any>(`/api/collection/${id}`, { method: "DELETE" });

// Wishlist
export const getWishlist = () => req<any>("/api/wishlist");
export const addToWishlist = (b: any) =>
  req<any>("/api/wishlist", { method: "POST", body: JSON.stringify(b) });
export const deleteWishlist = (card_id: string) =>
  req<any>(`/api/wishlist/${card_id}`, { method: "DELETE" });

// Home
export const getHome = () => req<any>("/api/home");
export const getPortfolioHistory = (days = 30) =>
  req<{ series: { date: string; value: number }[] }>(`/api/portfolio/history?days=${days}`);

// Rates
export const getRates = () =>
  req<{ base: string; rates: Record<string, number> }>("/api/rates", { auth: false });

// Set completion
export const getCollectionSets = () => req<any>("/api/collection/sets");

// Export
export const exportCollection = () =>
  req<{ filename: string; csv: string; count: number }>("/api/collection/export");
export const exportCollectionText = () =>
  req<{ filename: string; text: string; count: number }>("/api/collection/export/text");
export const exportCollectionList = () =>
  req<{
    items: {
      name: string;
      set_name: string;
      number: string;
      variant: string;
      condition: string;
      quantity: number;
      rarity: string;
    }[];
    count: number;
    total_qty: number;
  }>("/api/collection/export/list");
export const exportWishlistList = () =>
  req<{
    items: { name: string; set_name: string; number: string; variant: string; rarity: string }[];
    count: number;
  }>("/api/wishlist/export/list");
export const exportWishlist = (fmt: "text" | "csv" = "text") =>
  req<{ filename: string; text?: string; csv?: string; count: number }>(
    `/api/wishlist/export?fmt=${fmt}`,
  );

// Owned lookup + variants
export const getOwnedIds = () =>
  req<{ owned: string[]; wishlist: string[] }>("/api/owned/ids");
export const getVariants = () =>
  req<{ variants: { code: string; label: string }[] }>("/api/variants", { auth: false });

// Premium / Billing
export const getBillingStatus = () =>
  req<{
    is_premium: boolean;
    subscription_status: string | null;
    current_period_end: number | null;
    price_eur: number;
    features: string[];
  }>("/api/billing/status");
export const createCheckoutSession = () =>
  req<{ url: string; session_id: string }>("/api/billing/checkout-session", {
    method: "POST",
  });
export const cancelPremium = () =>
  req<{ cancel_at_period_end: boolean; current_period_end?: number }>("/api/billing/cancel", {
    method: "POST",
  });
export const getQuota = () =>
  req<{
    is_premium: boolean;
    scans: { used: number; limit: number | null; remaining: number | null };
    exports: { used: number; limit: number | null; remaining: number | null };
  }>("/api/quota");

// Achievements
export const getAchievements = () =>
  req<{
    stats: Record<string, number>;
    achievements: any[];
    unlocked_count: number;
    total: number;
  }>("/api/achievements");

// Sealed products
export const getSealedCatalog = (kind?: string) =>
  req<{ items: any[]; kinds: string[] }>(
    `/api/sealed/catalog${kind ? `?kind=${encodeURIComponent(kind)}` : ""}`,
    { auth: false },
  );
export const getSealedCollection = () =>
  req<{ items: any[]; total_cost: number; total_value: number; gain: number; gain_pct: number }>(
    "/api/sealed/collection",
  );
export const addSealed = (b: {
  sealed_id: string;
  purchase_price?: number;
  quantity?: number;
  notes?: string;
}) => req<any>("/api/sealed/collection", { method: "POST", body: JSON.stringify(b) });
export const removeSealed = (entry_id: string) =>
  req<any>(`/api/sealed/collection/${entry_id}`, { method: "DELETE" });

// Set shopping list
export const getSetShoppingList = (set_id: string, mode: "missing" | "owned" | "all" = "missing") =>
  req<{
    set: { id: string; name: string; total: number };
    mode: string;
    owned_count: number;
    missing_count: number;
    estimated_cost: number;
    missing: any[];
  }>(`/api/sets/${set_id}/shopping-list?mode=${mode}`);

// Card of the day
export const getCardOfTheDay = () =>
  req<{ card: any | null; date?: string; reason?: string }>("/api/card-of-the-day");

// Leaderboards
export const getLeaderboards = () =>
  req<{ top_value: any[]; top_gainers: any[]; generated_at: string }>(
    "/api/leaderboards/weekly",
    { auth: false },
  );

// Grading population
export const getGradingPopulation = (card_id: string) =>
  req<any>(`/api/grading/population/${card_id}`, { auth: false });

// Listing safety
export const getListingSafety = (listing_id: string) =>
  req<{
    score: number;
    verdict: "safe" | "caution" | "risky";
    flags: { code: string; severity: string; message: string }[];
    market_price: number | null;
  }>(`/api/listings/${listing_id}/safety`, { auth: false });

// Grading estimator
export const gradeCard = (image_base64: string, card_id?: string) =>
  req<any>("/api/grading/estimate", {
    method: "POST",
    body: JSON.stringify({ image_base64, card_id }),
  });

// Deals
export const getDeals = (limit = 20) =>
  req<{ deals: any[] }>(`/api/deals?limit=${limit}`, { auth: false });

// Trades
export const listTrades = () => req<{ trades: any[] }>("/api/trades");
export const createTrade = (b: any) =>
  req<any>("/api/trades", { method: "POST", body: JSON.stringify(b) });
export const deleteTrade = (id: string) =>
  req<any>(`/api/trades/${id}`, { method: "DELETE" });

// Share
export const getShare = () => req<{ enabled: boolean; share_id?: string }>("/api/share");
export const setShare = (enabled: boolean) =>
  req<{ enabled: boolean; share_id?: string }>("/api/share", {
    method: "POST",
    body: JSON.stringify({ enabled }),
  });
export const getPublicCollection = (share_id: string) =>
  req<any>(`/api/public/collection/${share_id}`, { auth: false });

// Social — profile / follow
export const updateProfile = (b: {
  handle?: string;
  bio?: string;
  pinned_card_ids?: string[];
}) => req<any>("/api/profile", { method: "PATCH", body: JSON.stringify(b) });
export const searchUsers = (q: string) =>
  req<{ users: any[] }>(`/api/users/search?q=${encodeURIComponent(q)}`, { auth: false });
export const getUser = (handleOrId: string) =>
  req<any>(`/api/users/${encodeURIComponent(handleOrId)}`, { auth: false });
export const follow = (user_id: string) =>
  req<any>(`/api/follow/${user_id}`, { method: "POST" });
export const unfollow = (user_id: string) =>
  req<any>(`/api/follow/${user_id}`, { method: "DELETE" });
export const followStatus = (user_id: string) =>
  req<{ following: boolean }>(`/api/follow/status/${user_id}`);
export const getUserListings = (user_id: string) =>
  req<{ listings: any[] }>(`/api/users/${user_id}/listings`, { auth: false });

// Marketplace
export const listMarket = (params: {
  q?: string;
  max_price?: number;
  min_price?: number;
  condition?: string;
} = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v != null && v !== "") p.set(k, String(v));
  });
  return req<{ listings: any[] }>(`/api/listings?${p.toString()}`);
};
export const getMyListings = () => req<{ listings: any[] }>("/api/listings/mine");
export const getListing = (id: string) =>
  req<any>(`/api/listings/${id}`, { auth: false });
export const createListing = (b: any) =>
  req<any>("/api/listings", { method: "POST", body: JSON.stringify(b) });
export const patchListing = (id: string, b: any) =>
  req<any>(`/api/listings/${id}`, { method: "PATCH", body: JSON.stringify(b) });
export const deleteListing = (id: string) =>
  req<any>(`/api/listings/${id}`, { method: "DELETE" });

// Messages
export const listThreads = () => req<{ threads: any[] }>("/api/messages/threads");
export const getUnreadCount = () => req<{ count: number }>("/api/messages/unread-count");
export const getThread = (other: string) =>
  req<{ messages: any[]; other: any }>(`/api/messages/${other}`);
export const sendMessage = (b: {
  to_user_id: string;
  text: string;
  listing_id?: string;
}) => req<any>("/api/messages", { method: "POST", body: JSON.stringify(b) });

// Feed
export const getFeed = (limit = 30) => req<{ items: any[] }>(`/api/feed?limit=${limit}`);

// Posts (social)
export const createPost = (b: { text?: string; image_base64?: string; card_id?: string }) =>
  req<any>("/api/posts", { method: "POST", body: JSON.stringify(b) });
export const listPosts = (user_id?: string, limit = 30) => {
  const p = new URLSearchParams();
  if (user_id) p.set("user_id", user_id);
  p.set("limit", String(limit));
  return req<{ posts: any[] }>(`/api/posts?${p.toString()}`);
};
export const getPost = (id: string) => req<any>(`/api/posts/${id}`);
export const deletePost = (id: string) =>
  req<any>(`/api/posts/${id}`, { method: "DELETE" });
export const likePost = (id: string) =>
  req<any>(`/api/posts/${id}/like`, { method: "POST" });
export const unlikePost = (id: string) =>
  req<any>(`/api/posts/${id}/like`, { method: "DELETE" });
export const listComments = (id: string) =>
  req<{ comments: any[] }>(`/api/posts/${id}/comments`);
export const createComment = (id: string, text: string) =>
  req<any>(`/api/posts/${id}/comments`, { method: "POST", body: JSON.stringify({ text }) });
export const deleteComment = (post_id: string, comment_id: string) =>
  req<any>(`/api/posts/${post_id}/comments/${comment_id}`, { method: "DELETE" });

// Alerts
export const getAlerts = () => req<any>("/api/alerts");
export const createAlert = (b: any) =>
  req<any>("/api/alerts", { method: "POST", body: JSON.stringify(b) });
export const deleteAlert = (id: string) =>
  req<any>(`/api/alerts/${id}`, { method: "DELETE" });

// Push
export const registerPush = (b: {
  user_id: string;
  platform: string;
  device_token: string;
}) => req("/api/register-push", { method: "POST", body: JSON.stringify(b) });

// Admin (dev only)
export const tickPrices = () => req("/api/admin/tick-prices", { method: "POST" });

export { BACKEND_URL };
