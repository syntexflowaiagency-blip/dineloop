'use client';

import { useState } from 'react';
import { Info } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useToast } from '@/components/providers/toast-provider';
import { PageSkeleton } from '@/components/shared/ui-bits';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import type { BusinessType, FulfilmentMode, MenuItem, RestaurantSettings, ThemePresetId } from '@/lib/domain/types';
import { ALLOWED_FULFILMENT_MODES, BUSINESS_TYPE_LABELS, DEFAULT_FULFILMENT_MODES, FULFILMENT_LABELS } from '@/lib/domain/rules';
import { THEME_PRESETS } from '@/lib/theme/presets';
import { cn } from '@/lib/utils';

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export default function AdminSettingsPage() {
  const { snapshot, mutate, role, mode, setMode } = useTableFlow();
  const { pushToast } = useToast();
  const [form, setForm] = useState<RestaurantSettings | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [businessBusy, setBusinessBusy] = useState(false);
  const [appearanceBusy, setAppearanceBusy] = useState(false);

  if (!snapshot) return <PageSkeleton cards={4} />;

  const current = form ?? snapshot.restaurant.settings;
  const restaurant = snapshot.restaurant;
  const menuItems = [...snapshot.menuItems].sort((a, b) => a.name.localeCompare(b.name) || a.sortOrder - b.sortOrder);
  const allowedModes = ALLOWED_FULFILMENT_MODES[snapshot.restaurant.businessType];

  function update<K extends keyof RestaurantSettings>(key: K, value: RestaurantSettings[K]) {
    setForm({ ...current, [key]: value });
    setSaved(false);
    setError(null);
  }

  function updatePercent(key: 'taxBps' | 'serviceChargeBps', raw: string) {
    const percent = clamp(Number(raw), 0, 100);
    update(key, Math.round(percent * 100));
  }

  function toggleSpecialList(key: 'recommendationMenuItemIds' | 'addOnMenuItemIds', itemId: string) {
    const list = current.specials[key];
    const next = list.includes(itemId) ? list.filter((id) => id !== itemId) : [...list, itemId];
    update('specials', { ...current.specials, [key]: next });
  }

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(false);
    const result = await mutate({ type: 'UPDATE_SETTINGS', role, settings: current });
    setBusy(false);
    if (result.ok) {
      setSaved(true);
      setForm(null);
      pushToast({ tone: 'success', title: 'Settings saved', description: 'Restaurant settings updated across all interfaces.' });
    } else {
      const msg = result.error ?? 'Settings could not be saved.';
      setError(msg);
      pushToast({ tone: 'error', title: 'Save failed', description: msg });
    }
  }

  async function updateBusiness(nextType: BusinessType, nextModes: FulfilmentMode[]) {
    setBusinessBusy(true);
    setError(null);
    setSaved(false);
    const result = await mutate({
      type: 'UPDATE_BUSINESS_PROFILE',
      role,
      businessType: nextType,
      fulfilmentModes: nextModes,
    });
    setBusinessBusy(false);
    if (result.ok) {
      setSaved(true);
      pushToast({ tone: 'success', title: 'Business setup updated' });
    } else {
      const msg = result.error ?? 'Business configuration could not be saved.';
      setError(msg);
      pushToast({ tone: 'error', title: 'Update failed', description: msg });
    }
  }

  function changeBusinessType(nextType: BusinessType) {
    const allowed = ALLOWED_FULFILMENT_MODES[nextType];
    const kept = restaurant.fulfilmentModes.filter((mode) => allowed.includes(mode));
    void updateBusiness(nextType, kept.length > 0 ? kept : DEFAULT_FULFILMENT_MODES[nextType]);
  }

  function toggleFulfilment(mode: FulfilmentMode) {
    const currentModes = restaurant.fulfilmentModes;
    if (currentModes.includes(mode) && currentModes.length === 1) {
      setError('At least one fulfilment mode must stay enabled.');
      return;
    }
    const next = currentModes.includes(mode)
      ? currentModes.filter((entry) => entry !== mode)
      : [...currentModes, mode];
    void updateBusiness(restaurant.businessType, next);
  }

  async function applyThemePreset(themePreset: ThemePresetId) {
    if (themePreset === restaurant.themePreset || appearanceBusy) return;
    setAppearanceBusy(true);
    setError(null);
    const result = await mutate({
      type: 'UPDATE_BRANDING',
      role,
      logoUrl: restaurant.logoUrl,
      theme: restaurant.theme,
      themePreset,
    });
    setAppearanceBusy(false);
    if (result.ok) {
      pushToast({ tone: 'success', title: 'Brand theme updated', description: 'The palette now applies to this interface and future QR codes.' });
    } else {
      const msg = result.error ?? 'The brand theme could not be saved.';
      setError(msg);
      pushToast({ tone: 'error', title: 'Theme not saved', description: msg });
    }
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">Settings</h1>
      <p className="mt-1 text-sm text-muted">Restaurant-wide billing, guest experience and workflow options.</p>

      <section className="mt-6 rounded-card border border-line bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-ink">{snapshot.restaurant.name}</h2>
            <p className="text-sm text-muted">{snapshot.restaurant.tagline}</p>
          </div>
          <span className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-muted">
            {snapshot.restaurant.currency} · {snapshot.restaurant.slug}
          </span>
        </div>
      </section>

      <Card title="Business & fulfilment" description="One shared app for restaurants, cafés and bakeries. The restaurant table flow stays the default.">
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="tf-label" htmlFor="business-type">Business type</label>
            <select
              id="business-type"
              className="tf-input"
              value={snapshot.restaurant.businessType}
              disabled={businessBusy}
              onChange={(event) => changeBusinessType(event.target.value as BusinessType)}
            >
              {(Object.keys(BUSINESS_TYPE_LABELS) as BusinessType[]).map((type) => (
                <option key={type} value={type}>{BUSINESS_TYPE_LABELS[type]}</option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-muted">Changing the type resets unavailable fulfilment modes.</p>
          </div>
          <div>
            <span className="tf-label">Fulfilment modes</span>
            <div className="space-y-2">
              {allowedModes.map((mode) => {
                const checked = snapshot.restaurant.fulfilmentModes.includes(mode);
                return (
                  <label key={mode} className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={businessBusy}
                      onChange={() => toggleFulfilment(mode)}
                    />
                    <span className="font-medium text-ink">{FULFILMENT_LABELS[mode]}</span>
                  </label>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-muted">Bakery and café pickup modes reuse the same menu, bill and payment lifecycle.</p>
          </div>
        </div>
      </Card>

      <Card title="Appearance" description="Brand palette for this business and the display mode for this device. Changes apply instantly and stay saved.">
        <div className="grid gap-3 sm:grid-cols-2">
          {THEME_PRESETS.map((preset) => {
            const active = restaurant.themePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                disabled={appearanceBusy}
                onClick={() => void applyThemePreset(preset.id)}
                className={cn(
                  'rounded-xl border p-3 text-left transition-colors disabled:opacity-60',
                  active ? 'border-forest bg-surface ring-2 ring-forest/20' : 'border-line bg-card hover:border-forest/40',
                )}
              >
                <span className="flex gap-1.5" aria-hidden>
                  {preset.swatches.map((color) => (
                    <span key={color} className="h-6 w-6 rounded-full border border-black/10" style={{ backgroundColor: color }} />
                  ))}
                </span>
                <span className="mt-2 block text-sm font-semibold text-ink">{preset.label}</span>
                <span className="mt-0.5 block text-xs text-muted">{preset.description}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-5 border-t border-line pt-4">
          <span className="tf-label">Display mode</span>
          <div className="mt-2 inline-flex rounded-full border border-line bg-surface p-1">
            {(['light', 'dark', 'system'] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={mode === option}
                onClick={() => setMode(option)}
                className={cn(
                  'min-h-8 rounded-full px-3 text-xs font-semibold transition-colors',
                  mode === option ? 'bg-forest text-white' : 'text-muted hover:text-ink',
                )}
              >
                {option === 'system' ? 'Auto' : option === 'light' ? 'Light' : 'Dark'}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">Display mode is remembered on this device. The brand palette is shared with all staff and guests.</p>
        </div>
      </Card>

      <Card title="Billing & tax" description="Applied automatically to every order.">
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="tf-label" htmlFor="tax-bps">Tax rate (%)</label>
            <input
              id="tax-bps"
              type="number"
              min="0"
              max="100"
              step="0.5"
              className="tf-input"
              value={(current.taxBps / 100).toFixed(1).replace(/\.0$/, '')}
              onChange={(event) => updatePercent('taxBps', event.target.value)}
            />
            <p className="mt-1.5 text-xs text-muted">Applied to every order line unless an item overrides it. 0–100%.</p>
          </div>
          <div>
            <label className="tf-label" htmlFor="service-bps">Service charge (%)</label>
            <input
              id="service-bps"
              type="number"
              min="0"
              max="100"
              step="0.5"
              className="tf-input"
              value={(current.serviceChargeBps / 100).toFixed(1).replace(/\.0$/, '')}
              onChange={(event) => updatePercent('serviceChargeBps', event.target.value)}
            />
            <p className="mt-1.5 text-xs text-muted">Calculated on the order subtotal. 0–100%.</p>
          </div>
        </div>
        <div className="mt-5">
          <label className="tf-label" htmlFor="tax-breakup">Invoice GST breakup</label>
          <select
            id="tax-breakup"
            className="tf-input"
            value={current.taxBreakup ?? 'cgst_sgst'}
            onChange={(event) => update('taxBreakup', event.target.value as RestaurantSettings['taxBreakup'])}
          >
            <option value="cgst_sgst">CGST + SGST (intra-state)</option>
            <option value="igst">IGST (inter-state)</option>
          </select>
          <p className="mt-1.5 text-xs text-muted">Controls how the tax total is split on the downloadable PDF invoice.</p>
        </div>
        <div className="mt-5 border-t border-line pt-2">
          <ToggleRow label="Tipping" description="Allow guests to add an optional tip on the bill." checked={current.tippingEnabled} onChange={(value) => update('tippingEnabled', value)} />
        </div>
      </Card>

      <Card title="Customer experience" description="Wi-Fi, loyalty, specials and optional guest links.">
        <div className="divide-y divide-line">
          <div className="pb-5">
            <ToggleRow
              label="Guest Wi-Fi"
              description="Show Wi-Fi details to guests in their order flow."
              checked={current.wifi.enabled}
              onChange={(value) => update('wifi', { ...current.wifi, enabled: value })}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="tf-label" htmlFor="wifi-ssid">Network name (SSID)</label>
                <input id="wifi-ssid" className="tf-input" value={current.wifi.ssid} onChange={(event) => update('wifi', { ...current.wifi, ssid: event.target.value })} placeholder="Olive Kitchen Guest" />
              </div>
              <div>
                <label className="tf-label" htmlFor="wifi-password">Password</label>
                <input id="wifi-password" className="tf-input" value={current.wifi.password} onChange={(event) => update('wifi', { ...current.wifi, password: event.target.value })} placeholder="welcome123" autoComplete="off" />
              </div>
              <div className="sm:col-span-2">
                <label className="tf-label" htmlFor="wifi-instructions">Instructions <span className="font-normal normal-case">(optional)</span></label>
                <textarea id="wifi-instructions" className="tf-input min-h-20" value={current.wifi.instructions} onChange={(event) => update('wifi', { ...current.wifi, instructions: event.target.value })} placeholder="Connect automatically, or ask staff for help." />
              </div>
              <div className="sm:col-span-2">
                <label className="tf-label" htmlFor="wifi-shortcut">Shortcut URL <span className="font-normal normal-case">(optional)</span></label>
                <input id="wifi-shortcut" className="tf-input" value={current.wifi.shortcutUrl} onChange={(event) => update('wifi', { ...current.wifi, shortcutUrl: event.target.value })} placeholder="WIFI:T:WPA;S:...;;" />
                <p className="mt-1.5 text-xs text-muted">Leave blank if you do not want to offer a connection shortcut.</p>
              </div>
            </div>
          </div>

          <div className="py-5">
            <ToggleRow
              label="Loyalty"
              description="Track qualifying visits and let staff redeem a reward."
              checked={current.loyalty.enabled}
              onChange={(value) => update('loyalty', { ...current.loyalty, enabled: value })}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="tf-label" htmlFor="loyalty-visits">Visits needed for a reward</label>
                <input
                  id="loyalty-visits"
                  type="number"
                  min="2"
                  max="50"
                  className="tf-input"
                  value={current.loyalty.eligibleVisits}
                  onChange={(event) => update('loyalty', { ...current.loyalty, eligibleVisits: Math.round(clamp(Number(event.target.value), 2, 50)) })}
                />
                <p className="mt-1.5 text-xs text-muted">Minimum 2, maximum 50 visits.</p>
              </div>
              <div>
                <label className="tf-label" htmlFor="loyalty-reward">Reward description</label>
                <input id="loyalty-reward" className="tf-input" value={current.loyalty.rewardDescription} onChange={(event) => update('loyalty', { ...current.loyalty, rewardDescription: event.target.value })} placeholder="A complimentary dessert on your next visit" />
              </div>
              <div>
                <label className="tf-label" htmlFor="loyalty-expiry">Reward code validity (days)</label>
                <input
                  id="loyalty-expiry"
                  type="number"
                  min="1"
                  max="365"
                  className="tf-input"
                  value={current.loyalty.rewardExpiryDays}
                  onChange={(event) => update('loyalty', { ...current.loyalty, rewardExpiryDays: Math.round(clamp(Number(event.target.value), 1, 365)) })}
                />
                <p className="mt-1.5 text-xs text-muted">A unique code is issued when the stamp card fills. Default 14 days.</p>
              </div>
            </div>
            <p className="mt-3 rounded-xl bg-surface px-3 py-2 text-xs text-muted">
              Qualifying event: closed orders only. This is fixed and applied automatically.
            </p>
          </div>

          <div className="py-5">
            <h3 className="text-sm font-semibold text-ink">Highlights on the guest menu</h3>
            <p className="mt-0.5 text-xs text-muted">Pick menu items to feature. Items marked unavailable are not promoted.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <MenuSelect
                id="featured-item"
                label="Featured item"
                value={current.specials.featuredMenuItemId}
                items={menuItems}
                onChange={(value) => update('specials', { ...current.specials, featuredMenuItemId: value })}
              />
              <MenuSelect
                id="today-special-item"
                label="Today's special item"
                value={current.specials.todaySpecialMenuItemId}
                items={menuItems}
                onChange={(value) => update('specials', { ...current.specials, todaySpecialMenuItemId: value })}
              />
              <div className="sm:col-span-2">
                <label className="tf-label" htmlFor="special-label">Today&apos;s special label</label>
                <input
                  id="special-label"
                  className="tf-input"
                  value={current.specials.todaySpecialLabel}
                  onChange={(event) => update('specials', { ...current.specials, todaySpecialLabel: event.target.value })}
                  placeholder="Today's special"
                />
              </div>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <MultiItemPicker label="Recommendations" hint="Shown as suggestions on the menu." items={menuItems} selectedIds={current.specials.recommendationMenuItemIds} onToggle={(id) => toggleSpecialList('recommendationMenuItemIds', id)} />
              <MultiItemPicker label="Add-ons" hint="Shown as optional extras during ordering." items={menuItems} selectedIds={current.specials.addOnMenuItemIds} onToggle={(id) => toggleSpecialList('addOnMenuItemIds', id)} />
            </div>
          </div>

          <div className="pt-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="tf-label" htmlFor="review-url">Review link <span className="font-normal normal-case">(optional)</span></label>
                <input
                  id="review-url"
                  type="url"
                  className="tf-input"
                  value={current.reviewUrl}
                  onChange={(event) => update('reviewUrl', event.target.value)}
                  placeholder="https://…"
                  maxLength={500}
                />
                <p className="mt-1.5 text-xs text-muted">Optional public review page. Staff may share it with guests who leave feedback; nothing is sent automatically.</p>
              </div>
            </div>
            <ToggleRow label="Feedback" description="Show the feedback route after an order." checked={current.feedbackEnabled} onChange={(value) => update('feedbackEnabled', value)} />
          </div>
        </div>
      </Card>

      <Card title="Operations" description="Timing alerts and staff defaults.">
        <div className="divide-y divide-line">
          <div className="pb-5">
            <ToggleRow
              label="Delay detection"
              description="Flag orders that pass their estimated time plus grace period."
              checked={current.operations.delayDetectionEnabled}
              onChange={(value) => update('operations', { ...current.operations, delayDetectionEnabled: value })}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="tf-label" htmlFor="delay-grace">Delay grace (minutes)</label>
                <input
                  id="delay-grace"
                  type="number"
                  min="0"
                  max="240"
                  className="tf-input"
                  value={current.operations.delayGraceMinutes}
                  onChange={(event) => update('operations', { ...current.operations, delayGraceMinutes: Math.round(clamp(Number(event.target.value), 0, 240)) })}
                />
                <p className="mt-1.5 text-xs text-muted">Added to the estimate before an order is marked late. 0–240.</p>
              </div>
              <div>
                <label className="tf-label" htmlFor="assistance-threshold">Assistance response threshold (minutes)</label>
                <input
                  id="assistance-threshold"
                  type="number"
                  min="1"
                  max="240"
                  className="tf-input"
                  value={current.operations.assistanceResponseThresholdMinutes}
                  onChange={(event) => update('operations', { ...current.operations, assistanceResponseThresholdMinutes: Math.round(clamp(Number(event.target.value), 1, 240)) })}
                />
                <p className="mt-1.5 text-xs text-muted">When unanswered requests are escalated. 1–240.</p>
              </div>
            </div>
          </div>
          <div className="divide-y divide-line pt-2">
            <ToggleRow label="Sound alerts by default" description="Initial setting for kitchen and admin sound toggles." checked={current.soundAlertsDefault} onChange={(value) => update('soundAlertsDefault', value)} />
            <div className="pt-2">
              <ToggleRow
                label="Pause new customer ordering"
                description="Temporarily block new orders on the customer menu without altering individual item availability."
                checked={Boolean(current.operations.orderingPaused)}
                onChange={(value) => update('operations', { ...current.operations, orderingPaused: value })}
              />
              {current.operations.orderingPaused && (
                <div className="pb-2">
                  <label className="tf-label" htmlFor="pause-message">Pause message <span className="font-normal normal-case">(optional)</span></label>
                  <input
                    id="pause-message"
                    className="tf-input"
                    maxLength={200}
                    value={current.operations.orderingPausedMessage ?? ''}
                    onChange={(event) => update('operations', { ...current.operations, orderingPausedMessage: event.target.value })}
                    placeholder="Kitchen is catching up — ordering will resume in 10 minutes."
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </Card>

      <Card title="Payments" description="Demo payment routing for this restaurant.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="tf-label" htmlFor="payment-provider">Payment provider</label>
            <select
              id="payment-provider"
              className="tf-input"
              value={current.payments.provider}
              onChange={(event) => update('payments', { ...current.payments, provider: event.target.value as RestaurantSettings['payments']['provider'] })}
            >
              <option value="none">None — no gateway</option>
              <option value="local_simulator">Local simulator (demo)</option>
              <option value="razorpay_sandbox">Razorpay sandbox</option>
            </select>
          </div>
          <div className="flex flex-col justify-end">
            <span className="tf-label">Mode</span>
            <span className="inline-flex min-h-10 w-fit items-center rounded-full border border-line bg-surface px-3 text-xs font-semibold text-muted">Sandbox only</span>
          </div>
        </div>
        <div className="mt-5 border-t border-line pt-2">
          <ToggleRow label="UPI demo method" description="Offer the simulated UPI payment option to guests." checked={current.payments.upiEnabled} onChange={(value) => update('payments', { ...current.payments, upiEnabled: value })} />
          <ToggleRow label="Cash at reception" description="Let guests request to pay cash. Staff must confirm receipt before the bill settles." checked={current.payments.cashEnabled} onChange={(value) => update('payments', { ...current.payments, cashEnabled: value })} />
        </div>
        <div className="mt-3 flex items-start gap-2 rounded-xl bg-surface p-3 text-xs text-muted">
          <Info size={14} className="mt-0.5 shrink-0 text-forestText" />
          <p>Sandbox only. Gateway keys and secrets are environment variables on the server; they are never stored in restaurant settings or shown on this page.</p>
        </div>
      </Card>

      <section className="mt-5 flex flex-wrap items-center gap-3 rounded-card border border-line bg-card p-5">
        <Button onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</Button>
        {saved && <span className="text-sm font-semibold text-success">Settings saved to the shared demo state.</span>}
        {form && !saved && !error && <span className="text-sm text-muted">Unsaved changes</span>}
        {error && <span role="alert" className="text-sm font-semibold text-terracotta">{error}</span>}
        <p className="w-full text-xs text-muted">Saved settings apply to all staff and guests sharing this demo state.</p>
      </section>

      <div className="mt-4 flex items-start gap-3 rounded-card border border-line bg-card p-4 text-sm text-muted">
        <Info size={16} className="mt-0.5 shrink-0 text-forestText" />
        <p>Order workflow is fixed: New → Preparing → Ready → Served → Received → Closed, with Served → Closed as a staff fallback when the guest does not respond. Cancellation is a separate path. Payment status is independent. These rules are enforced in the domain layer and cannot be changed here.</p>
      </div>
    </div>
  );
}

function Card({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="mt-5 rounded-card border border-line bg-card p-5">
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      <p className="mt-0.5 text-xs text-muted">{description}</p>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function ToggleRow({ label, description, checked, onChange }: { label: string; description: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <div className="text-sm font-semibold text-ink">{label}</div>
        <div className="mt-0.5 text-xs text-muted">{description}</div>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}

function MenuSelect({
  id, label, value, items, onChange,
}: {
  id: string;
  label: string;
  value: string;
  items: MenuItem[];
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label className="tf-label" htmlFor={id}>{label}</label>
      <select id={id} className="tf-input" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">None selected</option>
        {items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </div>
  );
}

function MultiItemPicker({
  label, hint, items, selectedIds, onToggle,
}: {
  label: string;
  hint: string;
  items: MenuItem[];
  selectedIds: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <div>
      <div className="tf-label">{label}</div>
      <p className="mb-2 text-xs text-muted">{hint}</p>
      <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto rounded-xl border border-line p-2">
        {items.length === 0 && <span className="text-xs text-muted">No menu items yet.</span>}
        {items.map((item) => {
          const active = selectedIds.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => onToggle(item.id)}
              className={cn(
                'min-h-8 rounded-full border px-2.5 py-1 text-xs font-semibold',
                active ? 'border-forest bg-forest text-white' : 'border-line bg-card text-muted hover:text-ink',
              )}
            >
              {item.name}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-xs text-muted">{selectedIds.length} selected</p>
    </div>
  );
}
