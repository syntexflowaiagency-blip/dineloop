'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  ImagePlus,
  Table2,
  Upload,
  Utensils,
} from 'lucide-react';
import { DemoBanner } from '@/components/layout/demo-banner';
import { Logo } from '@/components/brand/logo';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/input';
import { isDemoBannerVisible } from '@/lib/auth/demo-mode';
import type { RestaurantProfile } from '@/lib/domain/types';
import { DEFAULT_THEME } from '@/lib/setup/colors';
import { MENU_CSV_TEMPLATE, parseMenuCsv } from '@/lib/setup/csv';
import { cn } from '@/lib/utils';

const steps = [
  { id: 1, label: 'Café details', icon: Table2 },
  { id: 2, label: 'Logo', icon: ImagePlus },
  { id: 3, label: 'Menu upload', icon: Utensils },
  { id: 4, label: 'Go live', icon: Check },
] as const;

export default function SetupPage() {
  const { snapshot, mutate, role, setRole, tableNumber } = useTableFlow();
  const [step, setStep] = useState(1);
  const [profile, setProfile] = useState<RestaurantProfile | null>(null);
  const [tableCount, setTableCount] = useState(8);
  const [tableTouched, setTableTouched] = useState(false);
  const [logoUrl, setLogoUrl] = useState('');
  const [csv, setCsv] = useState('');
  const [replaceMenu, setReplaceMenu] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [origin, setOrigin] = useState('');
  const logoInput = useRef<HTMLInputElement>(null);
  const csvInput = useRef<HTMLInputElement>(null);

  useEffect(() => setRole('owner'), [setRole]);
  useEffect(() => setOrigin(window.location.origin), []);

  useEffect(() => {
    if (!snapshot) return;
    if (!profile) {
      const { name, slug, tagline, logoText, address, phone, email, gstin } = snapshot.restaurant;
      setProfile({ name, slug, tagline, logoText, address, phone, email, gstin });
    }
    if (!logoUrl && snapshot.restaurant.logoUrl) setLogoUrl(snapshot.restaurant.logoUrl);
    if (!tableTouched) setTableCount(snapshot.tables.length);
  }, [snapshot, profile, logoUrl, tableTouched]);

  const parsedMenu = useMemo(() => (csv.trim() ? parseMenuCsv(csv) : null), [csv]);
  const customerTable = snapshot?.tables.find((table) => table.tableNumber === tableNumber);
  const customerUrl =
    origin && customerTable?.active && customerTable.qrToken
      ? `${origin}/menu/${profile?.slug ?? snapshot?.restaurant.slug ?? 'olive-kitchen'}?table=${tableNumber}&k=${encodeURIComponent(customerTable.qrToken)}`
      : '';

  async function run(label: string, mutation: Parameters<typeof mutate>[0]) {
    setBusy(label);
    setError('');
    setMessage('');
    const result = await mutate(mutation);
    setBusy(null);
    if (!result.ok) {
      setError(result.error ?? `${label} could not be saved.`);
      return false;
    }
    setMessage(`${label} saved to the shared demo state.`);
    return true;
  }

  async function saveDetails() {
    if (!profile) return;
    const saved = await run('Café details', { type: 'UPDATE_RESTAURANT_PROFILE', role, profile });
    if (!saved) return;
    const tablesSaved = await run('Table layout', { type: 'SET_TABLE_COUNT', role, count: tableCount });
    if (!tablesSaved) return;
    setProfile(null);
    setTableTouched(false);
    setStep(2);
  }

  async function uploadLogo(file: File) {
    setError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Choose a PNG, JPEG or WebP logo.');
      return;
    }
    if (file.size > 2_000_000) {
      setError('Logo must be under 2 MB before resizing.');
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const context = canvas.getContext('2d');
      if (!context) {
        setError('This browser cannot resize the logo.');
        URL.revokeObjectURL(objectUrl);
        return;
      }
      context.fillStyle = '#FFFFFF';
      context.fillRect(0, 0, 256, 256);
      const scale = Math.min(256 / image.width, 256 / image.height);
      const width = image.width * scale;
      const height = image.height * scale;
      context.drawImage(image, (256 - width) / 2, (256 - height) / 2, width, height);
      setLogoUrl(canvas.toDataURL('image/png'));
      setMessage('Logo resized and ready to save.');
      URL.revokeObjectURL(objectUrl);
    };
    image.onerror = () => {
      setError('The logo could not be opened.');
      URL.revokeObjectURL(objectUrl);
    };
    image.src = objectUrl;
  }

  async function saveBranding() {
    const saved = await run('Branding', {
      type: 'UPDATE_BRANDING',
      role,
      logoUrl,
      theme: snapshot?.restaurant.theme ?? DEFAULT_THEME,
      themePreset: snapshot?.restaurant.themePreset ?? 'neutral',
    });
    if (saved) setStep(3);
  }

  async function readCsv(file: File) {
    setError('');
    if (file.size > 1_500_000) {
      setError('Menu CSV must be under 1.5 MB.');
      return;
    }
    setCsv(await file.text());
  }

  async function saveMenu() {
    if (!csv.trim()) {
      setError('Upload a CSV or paste menu rows first.');
      return;
    }
    if (!parsedMenu || parsedMenu.errors.length > 0) {
      setError('Fix the CSV errors shown below before importing.');
      return;
    }
    const saved = await run('Menu', { type: 'IMPORT_MENU', role, csv, mode: replaceMenu ? 'replace' : 'merge' });
    if (saved) setStep(4);
  }

  function downloadTemplate() {
    downloadFile(`${profile?.slug ?? 'cafe'}-menu-template.csv`, MENU_CSV_TEMPLATE, 'text/csv;charset=utf-8');
  }

  function exportSetup() {
    if (!snapshot) return;
    const config = {
      exportedAt: new Date().toISOString(),
      restaurant: snapshot.restaurant,
      tables: snapshot.tables,
      categories: snapshot.categories,
      groups: snapshot.groups,
      menuItems: snapshot.menuItems,
      settings: snapshot.restaurant.settings,
      menuCsv: csv || undefined,
    };
    downloadFile(`${snapshot.restaurant.slug}-setup.json`, JSON.stringify(config, null, 2), 'application/json');
  }

  const demoVisible = isDemoBannerVisible({
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE,
  });

  if (!snapshot || !profile) {
    return <main className="min-h-screen bg-surface p-8 text-sm text-muted">Loading café setup…</main>;
  }

  return (
    <main className="min-h-screen bg-surface pb-16">
      <DemoBanner compact />
      <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link href={demoVisible ? '/demo' : '/admin'} className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink">
              <ArrowLeft size={14} /> {demoVisible ? 'Back to demo home' : 'Back to admin'}
            </Link>
            <div className="mt-3 flex items-center gap-3">
              <Logo variant="mark" theme="auto" size={36} />
              <h1 className="text-3xl font-semibold tracking-tight text-ink">Café setup</h1>
            </div>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
              Configure this deployment for a real café: details, tables, logo and a menu CSV. A neutral DineLoop identity is used by default; choose a brand preset in Settings → Appearance, and switch light, dark or system mode from the top bar. Everything saves to the shared demo state.
            </p>
          </div>
          <Button variant="secondary" onClick={exportSetup}><Download size={16} /> Export setup</Button>
        </div>

        <nav className="mt-8 grid grid-cols-2 gap-2 md:grid-cols-4" aria-label="Setup steps">
          {steps.map((item) => {
            const Icon = item.icon;
            const active = step === item.id;
            const done = step > item.id;
            return (
              <button
                key={item.id}
                onClick={() => setStep(item.id)}
                className={cn(
                  'flex min-h-14 items-center gap-3 rounded-card border px-3 text-left text-sm font-semibold transition-colors',
                  active ? 'border-forest bg-forest text-white' : done ? 'border-success/30 bg-success/10 text-success' : 'border-line bg-card text-muted hover:bg-card',
                )}
              >
                <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', active ? 'bg-card/15' : 'bg-surface')}>
                  {done ? <Check size={16} /> : <Icon size={16} />}
                </span>
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {message && <p className="mt-5 rounded-xl bg-success/10 px-4 py-3 text-sm font-semibold text-success">{message}</p>}
        {error && <p className="mt-5 rounded-xl bg-terracotta/10 px-4 py-3 text-sm text-terracotta" role="alert">{error}</p>}

        <div className="mt-6">
          {step === 1 && (
            <Card className="p-5 md:p-7">
              <SectionTitle title="Restaurant details" description="This is the identity guests see on the menu, bill and QR codes." />
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <Field label="Café name">
                  <Input value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} />
                </Field>
                <Field label="Menu URL name" hint="Lowercase letters, numbers and hyphens.">
                  <Input value={profile.slug} onChange={(event) => setProfile({ ...profile, slug: event.target.value.toLowerCase() })} />
                </Field>
                <Field label="Tagline">
                  <Input value={profile.tagline} onChange={(event) => setProfile({ ...profile, tagline: event.target.value })} />
                </Field>
                <Field label="Logo letters" hint="Used until an image logo is uploaded.">
                  <Input value={profile.logoText} maxLength={6} onChange={(event) => setProfile({ ...profile, logoText: event.target.value.toUpperCase() })} />
                </Field>
                <Field label="Table count" hint="Generates T1…Tn and matching QR links.">
                  <Input
                    type="number"
                    min={1}
                    max={60}
                    value={tableCount}
                    onChange={(event) => { setTableCount(Number(event.target.value)); setTableTouched(true); }}
                  />
                </Field>
                <Field label="Phone">
                  <Input value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} placeholder="+91 …" />
                </Field>
                <Field label="Email">
                  <Input type="email" value={profile.email} onChange={(event) => setProfile({ ...profile, email: event.target.value })} placeholder="hello@cafe.example" />
                </Field>
                <Field label="Tax / GSTIN">
                  <Input value={profile.gstin} onChange={(event) => setProfile({ ...profile, gstin: event.target.value })} />
                </Field>
                <Field label="Address" className="sm:col-span-2">
                  <Textarea value={profile.address} onChange={(event) => setProfile({ ...profile, address: event.target.value })} />
                </Field>
              </div>

              <div className="mt-6 rounded-xl bg-surface p-4 text-sm">
                <div className="font-semibold text-ink">Guest menu link</div>
                <div className="mt-1 break-all text-muted">
                  {customerUrl || 'Save the table layout to generate a verified QR link.'}
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="mt-2"
                  disabled={!customerUrl}
                  onClick={() => void navigator.clipboard?.writeText(customerUrl)}
                >
                  <Copy size={13} /> Copy link
                </Button>
              </div>

              <StepActions onNext={() => void saveDetails()} busy={busy === 'Café details' || busy === 'Table layout'} />
            </Card>
          )}

          {step === 2 && (
            <Card className="p-5 md:p-7">
              <SectionTitle title="Café logo" description="Upload a logo shown across the menu, admin and bill. No colour analysis is needed." />
              <div className="mt-6 grid gap-6 md:grid-cols-[220px_1fr]">
                <div>
                  <div className="flex h-44 items-center justify-center overflow-hidden rounded-card border border-line bg-card">
                    {logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={logoUrl} alt="Uploaded café logo" className="h-full w-full object-contain p-3" />
                    ) : (
                      <span className="text-2xl font-bold tracking-widest text-forestText">{profile.logoText.slice(0, 4) || 'LOGO'}</span>
                    )}
                  </div>
                  <input
                    ref={logoInput}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void uploadLogo(file);
                    }}
                  />
                  <Button variant="secondary" className="mt-3 w-full" onClick={() => logoInput.current?.click()}>
                    <ImagePlus size={16} /> Upload logo
                  </Button>
                  {logoUrl && (
                    <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => setLogoUrl('')}>
                      Remove logo
                    </Button>
                  )}
                </div>

                <div className="rounded-card border border-line bg-surface p-5 text-sm leading-relaxed text-muted">
                  <div className="text-base font-semibold text-ink">Brand presets, two appearances</div>
                  <p className="mt-2">
                    DineLoop starts with a neutral platform identity. Pick a restaurant, café or bakery brand preset later in Settings → Appearance. The logo is resized locally to 256px and stored with your setup — no image is sent to an external service.
                  </p>
                  <p className="mt-3">
                    Use the <strong className="text-ink">appearance control</strong> in the top bar to switch light, dark or system mode. The whole interface updates without a reload.
                  </p>
                </div>
              </div>

              <StepActions onBack={() => setStep(1)} onNext={() => void saveBranding()} busy={busy === 'Branding'} />
            </Card>
          )}

          {step === 3 && (
            <Card className="p-5 md:p-7">
              <SectionTitle title="Menu upload" description="Use the CSV template. Add an Image URL per dish so cards show real food photos; prices are rupees and modifiers are added to the item price." />
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Button variant="secondary" onClick={downloadTemplate}><Download size={16} /> Download template</Button>
                <input
                  ref={csvInput}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void readCsv(file);
                  }}
                />
                <Button variant="secondary" onClick={() => csvInput.current?.click()}><Upload size={16} /> Upload CSV</Button>
                <span className="text-xs text-muted">or paste rows below</span>
              </div>

              <div className="mt-4">
                <Label htmlFor="menu-csv">Menu CSV</Label>
                <Textarea
                  id="menu-csv"
                  className="min-h-52 font-mono text-xs"
                  value={csv}
                  onChange={(event) => setCsv(event.target.value)}
                  placeholder={MENU_CSV_TEMPLATE.split('\n').slice(0, 3).join('\n')}
                />
              </div>

              {parsedMenu && (
                <div className="mt-5 rounded-card border border-line bg-card p-4">
                  <div className="flex flex-wrap items-center gap-3 text-sm font-semibold text-ink">
                    <span>{parsedMenu.items.length} items</span>
                    <span className="text-muted">·</span>
                    <span>{parsedMenu.categories.length} categories</span>
                    <span className="text-muted">·</span>
                    <span>{parsedMenu.items.reduce((sum, item) => sum + item.groups.length, 0)} customization groups</span>
                  </div>
                  {parsedMenu.errors.length > 0 && (
                    <ul className="mt-3 space-y-1 text-xs text-terracotta">
                      {parsedMenu.errors.slice(0, 8).map((entry) => <li key={`${entry.row}-${entry.message}`}>Row {entry.row}: {entry.message}</li>)}
                    </ul>
                  )}
                  {parsedMenu.warnings.length > 0 && (
                    <ul className="mt-3 space-y-1 text-xs text-muted">
                      {parsedMenu.warnings.slice(0, 5).map((entry) => <li key={entry}>{entry}</li>)}
                    </ul>
                  )}
                  {parsedMenu.errors.length === 0 && parsedMenu.items.length > 0 && (
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full min-w-[520px] text-left text-xs">
                        <thead className="border-b border-line text-muted"><tr><th className="py-2">Image</th><th>Category</th><th>Item</th><th>Price</th><th>Prep</th><th>Options</th></tr></thead>
                        <tbody className="divide-y divide-line">
                          {parsedMenu.items.slice(0, 6).map((item) => (
                            <tr key={`${item.category}-${item.name}`}>
                              <td className="py-2">
                                {item.imageUrl ? (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img src={item.imageUrl} alt="" className="h-9 w-9 rounded-lg border border-line object-cover" />
                                ) : <span className="text-muted">—</span>}
                              </td>
                              <td className="text-muted">{item.category}</td>
                              <td className="font-semibold text-ink">{item.name}</td>
                              <td className="text-ink">₹{(item.pricePaise / 100).toFixed(0)}</td>
                              <td className="text-muted">{item.preparationMinutes ? `${item.preparationMinutes}m` : '—'}</td>
                              <td className="text-muted">{item.groups.length}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              <label className="mt-5 flex items-start gap-3 rounded-xl border border-line bg-surface p-4 text-sm">
                <input
                  type="checkbox"
                  checked={replaceMenu}
                  onChange={(event) => setReplaceMenu(event.target.checked)}
                  className="mt-1 h-4 w-4 accent-[rgb(var(--tf-primary))]"
                />
                <span>
                  <span className="font-semibold text-ink">Replace the current menu</span>
                  <span className="mt-1 block text-xs text-muted">Uncheck to add to the existing menu. Historical orders are always preserved as inactive archive rows.</span>
                </span>
              </label>

              <StepActions onBack={() => setStep(2)} onNext={() => void saveMenu()} busy={busy === 'Menu'} nextLabel="Import menu" />
            </Card>
          )}

          {step === 4 && (
            <Card className="p-5 md:p-7">
              <SectionTitle title="Ready for service" description="Your café identity, logo, tables and menu are saved in the shared demo state. Choose light or dark at any time from the top bar." />
              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <LaunchCard href={customerUrl || null} title="Guest menu" description="Open the table menu with the current QR token." />
                <LaunchCard href="/admin" title="Admin" description="Orders, table requests, menu and analytics." />
                <LaunchCard href="/kitchen" title="Kitchen" description="Live preparation display." />
              </div>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button onClick={exportSetup}><Download size={16} /> Download setup file</Button>
                <Button variant="secondary" onClick={() => setStep(1)}>Edit setup again</Button>
              </div>
            </Card>
          )}
        </div>

        {demoVisible && (
          <p className="mt-8 text-xs text-muted">
            Demo mode: role switching is not authentication. For production use, add Supabase Auth, RLS-verified staff membership, and a real logo/asset upload path.
          </p>
        )}
      </div>
    </main>
  );
}

function SectionTitle({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h2 className="text-xl font-semibold text-ink">{title}</h2>
      <p className="mt-1 text-sm text-muted">{description}</p>
    </div>
  );
}

function Field({ label, hint, className, children }: { label: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <Label>{label}</Label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

function StepActions({
  onBack,
  onNext,
  busy,
  nextLabel = 'Save & continue',
}: {
  onBack?: () => void;
  onNext: () => void;
  busy?: boolean;
  nextLabel?: string;
}) {
  return (
    <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
      {onBack ? <Button variant="ghost" onClick={onBack}>Back</Button> : <span />}
      <Button onClick={onNext} disabled={busy}>{busy ? 'Saving…' : nextLabel} <ArrowRight size={16} /></Button>
    </div>
  );
}

function LaunchCard({ href, title, description }: { href: string | null; title: string; description: string }) {
  const content = (
    <>
      <div className="text-sm font-semibold text-ink">{title}</div>
      <p className="mt-1 text-xs text-muted">{href ? description : 'Save an active table to generate its verified QR link.'}</p>
    </>
  );
  return href ? (
    <Link href={href} className="rounded-card border border-line bg-card p-5 transition-colors hover:border-forest/40">
      {content}
    </Link>
  ) : (
    <div className="rounded-card border border-line bg-card p-5">{content}</div>
  );
}

function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}
