import React, { useEffect, useState } from "react";
import {
  Bell, CalendarDays, CheckCircle2, ChevronRight, Clock3, Heart, History,
  LogOut, Mail, Pencil, Scale, ShieldCheck, UserRound, X, Zap,
  IndianRupee, Layers, Settings, ShoppingCart, Store,
} from "lucide-react";
import { UserProfile, SearchHistoryItem } from "../types";

const defaultUserAvatar = new URL("../assets/images/user_profile_avatar_1784733370687.jpg", import.meta.url).href;

interface ProfileViewProps {
  user: UserProfile | null;
  onUpdateUser: (updated: UserProfile) => void;
  onNavigateTab: (tab: string) => void;
  history: SearchHistoryItem[];
  wishlistCount: number;
  alertsCount?: number;
  onLogout?: () => void;
}

type ModalName = "personal" | "notifications" | "privacy" | "currency" | "platforms" | null;

const STORE_OPTIONS = ["Amazon", "Flipkart", "Myntra", "Ajio", "Croma", "Tata CLIQ"];

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  history,
  wishlistCount,
  onUpdateUser,
  onNavigateTab,
  alertsCount = 0,
  onLogout,
}) => {
  const [activeModal, setActiveModal] = useState<ModalName>(null);
  const [name, setName] = useState(user?.name || "Smart Shopper");
  const [email, setEmail] = useState(user?.email || "");
  const [avatar, setAvatar] = useState(user?.avatar || "");
  const [currency, setCurrency] = useState(user?.preferences?.currency || "INR");
  const [emailAlerts, setEmailAlerts] = useState(user?.preferences?.emailAlerts ?? true);
  const [priceDropNotifications, setPriceDropNotifications] = useState(user?.preferences?.priceDropNotifications ?? true);
  const [preferredPlatforms, setPreferredPlatforms] = useState(user?.preferences?.preferredPlatforms || ["Amazon", "Flipkart"]);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    setName(user?.name || "Smart Shopper");
    setEmail(user?.email || "");
    setAvatar(user?.avatar || "");
    setCurrency(user?.preferences?.currency || "INR");
    setEmailAlerts(user?.preferences?.emailAlerts ?? true);
    setPriceDropNotifications(user?.preferences?.priceDropNotifications ?? true);
    setPreferredPlatforms(user?.preferences?.preferredPlatforms || ["Amazon", "Flipkart"]);
  }, [user]);

  const openSettings = (modal: Exclude<ModalName, null>) => {
    setName(user?.name || "Smart Shopper");
    setEmail(user?.email || "");
    setAvatar(user?.avatar || "");
    setCurrency(user?.preferences?.currency || "INR");
    setEmailAlerts(user?.preferences?.emailAlerts ?? true);
    setPriceDropNotifications(user?.preferences?.priceDropNotifications ?? true);
    setPreferredPlatforms(user?.preferences?.preferredPlatforms || ["Amazon", "Flipkart"]);
    setActiveModal(modal);
  };

  const savePreferences = (event?: React.FormEvent) => {
    event?.preventDefault();
    const updatedUser: UserProfile = {
      id: user?.id || `user_${Date.now()}`,
      name: name.trim() || "Smart Shopper",
      email: email.trim(),
      avatar: avatar.trim(),
      joinedDate: user?.joinedDate || new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" }),
      preferences: {
        emailAlerts,
        priceDropNotifications,
        currency,
        preferredPlatforms,
        darkMode: user?.preferences?.darkMode ?? true,
      },
    };

    onUpdateUser(updatedUser);
    setSavedSuccess(true);
    setActiveModal(null);
    window.setTimeout(() => setSavedSuccess(false), 2500);
  };

  const toggleStore = (store: string) => {
    setPreferredPlatforms((current) =>
      current.includes(store) ? current.filter((item) => item !== store) : [...current, store],
    );
  };

  const stats = [
    { label: "Wishlisted Items", count: wishlistCount, Icon: Heart, tone: "pink", tab: "wishlist" },
    { label: "Price Alerts", count: alertsCount, Icon: Bell, tone: "amber", tab: "alerts" },
    { label: "Comparisons", count: history.filter(item => (item.offersCount ?? item.resultData?.offers?.length ?? 0) > 1).length, Icon: Scale, tone: "cyan", tab: "history" },
    { label: "Searches", count: history.length, Icon: Clock3, tone: "violet", tab: "history" },
  ];
  const actions = [
    { label: "My Wishlist", description: "View your saved products", Icon: Heart, tone: "pink", tab: "wishlist" },
    { label: "My Price Alerts", description: "Manage your price drop alerts", Icon: Bell, tone: "amber", tab: "alerts" },
    { label: "Search History", description: "View your recent searches", Icon: History, tone: "violet", tab: "history" },
  ];
  const savedStores = user?.preferences?.preferredPlatforms || ["Amazon", "Flipkart"];
  const storesLabel = savedStores.length
    ? savedStores.slice(0, 2).join(", ") + (savedStores.length > 2 ? ` +${savedStores.length - 2}` : "")
    : "All stores";
  const shoppingSettings = [
    { label: "Preferred Stores", description: "Choose stores for price comparisons", Icon: Store, value: storesLabel, modal: "platforms" },
    { label: "Currency", description: "Set your preferred currency", Icon: IndianRupee, value: user?.preferences?.currency || "INR", modal: "currency" },
    { label: "Price Drop Notifications", description: "Manage price drop alert preferences", Icon: Bell, value: (user?.preferences?.priceDropNotifications ?? true) ? "Enabled" : "Disabled", modal: "notifications" },
  ] as const;
  const accountSettings = [
    { label: "Personal Information", description: "Update your name and other basic details", Icon: UserRound, modal: "personal" },
    { label: "Privacy & Security", description: "View account data and privacy information", Icon: ShieldCheck, modal: "privacy" },
  ] as const;
  const joinedDate = user?.joinedDate;
  const joined = joinedDate ? new Date(joinedDate) : null;
  const memberSince = joined && !Number.isNaN(joined.getTime())
    ? joined.toLocaleDateString("en-IN", { month: "short", year: "numeric" })
    : joinedDate;
  const [avatarFailed, setAvatarFailed] = useState(false);
  useEffect(() => setAvatarFailed(false), [user?.avatar]);

  const modalTitle: Record<Exclude<ModalName, null>, string> = {
    personal: "Personal information",
    notifications: "Notification preferences",
    privacy: "Privacy & security",
    currency: "Price display",
    platforms: "Preferred stores",
  };

  return (
    <div className="pl-profile">
      <section className="pl-profile-hero">
        <div className="pl-profile-wave" aria-hidden="true"><i /><i /><i /></div>
        <div className="pl-profile-avatar">
          {user?.avatar && user.avatar !== defaultUserAvatar && !avatarFailed
            ? <img src={user.avatar} alt="" onError={() => setAvatarFailed(true)} />
            : <span className="pl-profile-initial" aria-hidden="true">{(user?.name?.trim() || "Smart Shopper").charAt(0).toUpperCase()}</span>}
        </div>
        <div className="pl-profile-identity">
          <h1>{user?.name || "Smart Shopper"}</h1>
          <p><Mail aria-hidden="true" /><span>{user?.email || "No email added"}</span></p>
          {memberSince && <p><CalendarDays aria-hidden="true" /><span>Member since {memberSince}</span></p>}
        </div>
        <button type="button" className="pl-profile-edit" onClick={() => openSettings("personal")}>
          <Pencil aria-hidden="true" /> Edit Profile
        </button>
      </section>

      {savedSuccess && <div role="status" className="pl-profile-success"><CheckCircle2 size={18} /> Your profile preferences have been saved.</div>}

      <section className="pl-profile-stats" aria-label="Your activity">
        {stats.map(({ label, count, Icon, tone, tab }) => (
          <button type="button" key={label} className="pl-profile-stat" onClick={() => onNavigateTab(tab)}>
            <span className={`pl-profile-icon pl-tone-${tone}`}><Icon aria-hidden="true" /></span>
            <span className="pl-profile-stat-copy"><strong>{count}</strong><span>{label}</span></span>
          </button>
        ))}
      </section>

      <div className="pl-profile-panels">
        <section className="pl-profile-panel">
          <h2><UserRound aria-hidden="true" /> Account Details</h2>
          <dl className="pl-profile-details">
            <div><dt><UserRound aria-hidden="true" /> Full Name</dt><dd>{user?.name || "Smart Shopper"}</dd></div>
            <div><dt><Mail aria-hidden="true" /> Email</dt><dd>{user?.email || "Not set"}</dd></div>
            <div><dt><Layers aria-hidden="true" /> Account Type</dt><dd><span className="pl-profile-plan">Free</span></dd></div>
          </dl>
        </section>
        <section className="pl-profile-panel">
          <h2><Zap aria-hidden="true" /> Quick Actions</h2>
          <div className="pl-profile-actions">
            {actions.map(({ label, description, Icon, tone, tab }) => (
              <button type="button" key={label} onClick={() => onNavigateTab(tab)}>
                <span className={`pl-profile-icon pl-tone-${tone}`}><Icon aria-hidden="true" /></span>
                <span className="pl-profile-action-copy"><strong>{label}</strong><span>{description}</span></span>
                <ChevronRight className="pl-profile-chevron" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
        <section className="pl-profile-panel pl-profile-preferences">
          <h2><ShoppingCart aria-hidden="true" /> Shopping Preferences</h2>
          <div className="pl-profile-actions">
            {shoppingSettings.map(({ label, description, Icon, value, modal }) => (
              <button type="button" className="pl-profile-preference-row" key={label} onClick={() => openSettings(modal)}>
                <span className="pl-profile-icon pl-tone-violet"><Icon aria-hidden="true" /></span>
                <span className="pl-profile-action-copy"><strong>{label}</strong><span>{description}</span></span>
                <span className="pl-profile-setting-value">{value}</span>
                <ChevronRight className="pl-profile-chevron" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
        <section className="pl-profile-panel">
          <h2><Settings aria-hidden="true" /> Account Settings</h2>
          <div className="pl-profile-actions">
            {accountSettings.map(({ label, description, Icon, modal }) => (
              <button type="button" key={label} onClick={() => openSettings(modal)}>
                <span className="pl-profile-icon pl-tone-violet"><Icon aria-hidden="true" /></span>
                <span className="pl-profile-action-copy"><strong>{label}</strong><span>{description}</span></span>
                <ChevronRight className="pl-profile-chevron" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      </div>
      <button type="button" className="pl-profile-mobile-logout" onClick={onLogout}><LogOut size={18} /> Logout</button>

      {activeModal && (
        <div className="pl-profile-modal fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm" onKeyDown={(event) => { if (event.key === "Escape") setActiveModal(null); }} onMouseDown={(event) => {
          if (event.target === event.currentTarget) setActiveModal(null);
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="profile-modal-title" className="pl-profile-dialog max-h-[85vh] w-full max-w-md overflow-y-auto rounded-3xl p-5 shadow-2xl sm:p-6">
            <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-4">
              <h2 id="profile-modal-title" className="text-base font-extrabold text-slate-900">{modalTitle[activeModal]}</h2>
              <button type="button" aria-label="Close dialog" autoFocus onClick={() => setActiveModal(null)} className="rounded-full p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900">
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
            {activeModal !== "personal" && <button type="button" className="pl-profile-back" onClick={() => openSettings("personal")}>← Back to profile settings</button>}

            {activeModal === "personal" && (
              <form onSubmit={savePreferences} className="space-y-4">
                <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
                  Full name
                  <input value={name} onChange={(event) => setName(event.target.value)} required className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100" />
                </label>
                <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
                  Email address
                  <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100" />
                </label>
                <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
                  Profile image URL
                  <input type="url" value={avatar === defaultUserAvatar ? "" : avatar} onChange={(event) => setAvatar(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100" />
                </label>
                <button type="submit" className="w-full rounded-xl bg-orange-500 px-4 py-3 text-sm font-bold text-white hover:bg-orange-600">Save profile</button>
              </form>
            )}

            {activeModal === "personal" && (
              <div className="pl-profile-settings">
                {([["notifications", "Notifications"], ["privacy", "Login & security"], ["currency", "Currency"], ["platforms", "Preferred stores"]] as const).map(([id, label]) => (
                  <button type="button" key={id} onClick={() => openSettings(id)}>{label}<ChevronRight size={16} /></button>
                ))}
                <button type="button" onClick={() => { setActiveModal(null); onNavigateTab("dashboard"); }}>Browse categories<ChevronRight size={16} /></button>
              </div>
            )}

            {activeModal === "notifications" && (
              <form onSubmit={savePreferences} className="space-y-3">
                <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                  <span><span className="block text-sm font-bold text-slate-800">Email alerts</span><span className="mt-1 block text-xs text-slate-500">Receive updates about price drops.</span></span>
                  <input type="checkbox" checked={emailAlerts} onChange={(event) => setEmailAlerts(event.target.checked)} className="h-4 w-4 accent-orange-500" />
                </label>
                <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                  <span><span className="block text-sm font-bold text-slate-800">Price drop notifications</span><span className="mt-1 block text-xs text-slate-500">Enable notifications for tracked prices.</span></span>
                  <input type="checkbox" checked={priceDropNotifications} onChange={(event) => setPriceDropNotifications(event.target.checked)} className="h-4 w-4 accent-orange-500" />
                </label>
                <button type="submit" className="w-full rounded-xl bg-orange-500 px-4 py-3 text-sm font-bold text-white hover:bg-orange-600">Save preferences</button>
              </form>
            )}

            {activeModal === "privacy" && (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <ShieldCheck aria-hidden="true" className="mb-2 h-5 w-5 text-orange-500" />
                  <p className="text-sm font-bold text-slate-800">Your account data</p>
                  <p className="mt-1 text-xs leading-5 text-slate-600">Profile settings, search history, saved products, and price alerts are associated with your PriceLens account.</p>
                </div>
                <button type="button" onClick={() => { setActiveModal(null); onNavigateTab("history"); }} className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  View your search history <ChevronRight aria-hidden="true" className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => setActiveModal(null)} className="w-full rounded-xl bg-orange-500 px-4 py-3 text-sm font-bold text-white hover:bg-orange-600">Done</button>
              </div>
            )}

            {activeModal === "currency" && (
              <form onSubmit={savePreferences} className="space-y-4">
                <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
                  Display currency
                  <select value={currency} onChange={(event) => setCurrency(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-normal text-slate-900 outline-none focus:border-orange-400">
                    <option value="INR">INR (₹) · Indian Rupee</option>
                    <option value="USD">USD ($) · US Dollar</option>
                    <option value="EUR">EUR (€) · Euro</option>
                    <option value="GBP">GBP (£) · British Pound</option>
                  </select>
                </label>
                <p className="text-xs leading-5 text-slate-500">Store prices are shown in the currency selected in your preferences.</p>
                <button type="submit" className="w-full rounded-xl bg-orange-500 px-4 py-3 text-sm font-bold text-white hover:bg-orange-600">Save currency</button>
              </form>
            )}

            {activeModal === "platforms" && (
              <form onSubmit={savePreferences} className="space-y-2">
                <p className="mb-3 text-xs leading-5 text-slate-500">Choose the stores you want to prioritize when comparing products.</p>
                {STORE_OPTIONS.map((store) => (
                  <label key={store} className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-800">
                    {store}
                    <input type="checkbox" checked={preferredPlatforms.includes(store)} onChange={() => toggleStore(store)} className="h-4 w-4 accent-orange-500" />
                  </label>
                ))}
                <button type="submit" className="mt-2 w-full rounded-xl bg-orange-500 px-4 py-3 text-sm font-bold text-white hover:bg-orange-600">Save preferred stores</button>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

