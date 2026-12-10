'use client';

import { useEffect, useMemo, useState } from 'react';
import { Copy, Link2, PauseCircle, Pencil, PlayCircle, Plus, Search, Trash2 } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useToast } from '@/components/providers/toast-provider';
import { EmptyState, Money, PageSkeleton } from '@/components/shared/ui-bits';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { CustomizationGroup, MenuCategory, MenuItem } from '@/lib/domain/types';
import { cn, formatINR, makeId } from '@/lib/utils';

const IMAGE_PRESETS = [
  { label: 'Pizza', url: '/menu/pizza.svg' },
  { label: 'Pasta', url: '/menu/pasta.svg' },
  { label: 'Dessert', url: '/menu/dessert.svg' },
  { label: 'Drinks', url: '/menu/drinks.svg' },
  { label: 'Snacks', url: '/menu/snacks.svg' },
];

export default function AdminMenuPage() {
  const { snapshot, mutate, role } = useTableFlow();
  const { pushToast } = useToast();
  const [tab, setTab] = useState('items');
  const [search, setSearch] = useState('');
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [editingGroup, setEditingGroup] = useState<CustomizationGroup | null>(null);
  const [editingCategory, setEditingCategory] = useState<MenuCategory | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<MenuItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  type PairingDraft = { menuItemId: string; recommendedMenuItemId: string; weight: number; source: 'manual' | 'category' | 'cooccurrence' };
  const [pairDraft, setPairDraft] = useState<PairingDraft[]>([]);
  const [pairingsReady, setPairingsReady] = useState(false);
  const [pairBusy, setPairBusy] = useState(false);

  const items = useMemo(() => {
    if (!snapshot) return [];
    const term = search.trim().toLowerCase();
    return snapshot.menuItems
      .filter((item) => !term || item.name.toLowerCase().includes(term) || item.description.toLowerCase().includes(term))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [snapshot, search]);

  const sortedCategories = useMemo(
    () => (snapshot?.categories ?? []).slice().sort((a, b) => a.sortOrder - b.sortOrder),
    [snapshot],
  );

  useEffect(() => {
    if (tab !== 'pairings' || pairingsReady || !snapshot) return;
    setPairDraft(
      (snapshot.pairings ?? []).map((pairing) => ({
        menuItemId: pairing.menuItemId,
        recommendedMenuItemId: pairing.recommendedMenuItemId,
        weight: pairing.weight,
        source: pairing.source,
      })),
    );
    setPairingsReady(true);
  }, [tab, pairingsReady, snapshot]);

  if (!snapshot) return <PageSkeleton cards={4} />;

  const orderingPaused = Boolean(snapshot.restaurant.settings.operations.orderingPaused);

  function newItem() {
    setModalError(null);
    const firstCategory = sortedCategories.find((entry) => entry.active) ?? sortedCategories[0];
    setEditingItem({
      id: makeId('item'),
      restaurantId: snapshot!.restaurant.id,
      categoryId: firstCategory?.id ?? '',
      name: '',
      description: '',
      pricePaise: 0,
      imageUrl: '/menu/snacks.svg',
      available: true,
      sortOrder: snapshot!.menuItems.length + 1,
      preparationMinutes: null,
      taxOverrideBps: null,
      groupIds: [],
      featured: false,
    });
  }

  function newGroup() {
    setModalError(null);
    setEditingGroup({
      id: makeId('group'),
      restaurantId: snapshot!.restaurant.id,
      name: '',
      selectionType: 'single',
      required: false,
      minSelection: 0,
      maxSelection: 1,
      sortOrder: snapshot!.groups.length + 1,
      options: [],
    });
  }

  function newCategory() {
    setModalError(null);
    setEditingCategory({
      id: makeId('cat'),
      restaurantId: snapshot!.restaurant.id,
      name: '',
      sortOrder: snapshot!.categories.length + 1,
      active: true,
    });
  }

  async function saveItem(item: MenuItem) {
    setModalError(null);
    if (!item.name.trim()) { setModalError('Enter an item name.'); return; }
    if (!item.categoryId) { setModalError('Select or create a category first.'); return; }
    if (item.pricePaise <= 0) { setModalError('Price must be greater than ₹0.'); return; }
    setBusyId(item.id);
    const result = await mutate({ type: 'UPSERT_MENU_ITEM', role, item });
    setBusyId(null);
    if (result.ok) {
      setEditingItem(null);
      pushToast({ tone: 'success', title: `Saved ${item.name}` });
    } else {
      setModalError(result.error ?? 'Could not save menu item.');
    }
  }

  async function toggleItem(item: MenuItem) {
    setPageError(null);
    setBusyId(item.id);
    const result = await mutate({ type: 'UPSERT_MENU_ITEM', role, item: { ...item, available: !item.available } });
    setBusyId(null);
    if (result.ok) {
      pushToast({ tone: 'info', title: `${item.name} ${!item.available ? 'marked available' : 'marked sold out'}` });
    } else {
      setPageError(result.error ?? 'Could not update availability.');
    }
  }

  async function deleteItem(item: MenuItem) {
    setPageError(null);
    setBusyId(item.id);
    const result = await mutate({ type: 'DELETE_MENU_ITEM', role, itemId: item.id });
    setBusyId(null);
    setConfirmDelete(null);
    if (result.ok) {
      pushToast({ tone: 'info', title: `Deleted ${item.name}` });
    } else {
      setPageError(result.error ?? 'Could not delete item.');
    }
  }

  async function duplicateItem(item: MenuItem) {
    setPageError(null);
    setBusyId(item.id);
    const result = await mutate({ type: 'DUPLICATE_MENU_ITEM', role, itemId: item.id });
    setBusyId(null);
    if (result.ok) {
      pushToast({ tone: 'success', title: `Duplicated ${item.name}` });
    } else {
      setPageError(result.error ?? 'Could not duplicate item.');
    }
  }

  async function setAvailability(itemIds: string[], available: boolean) {
    if (itemIds.length === 0) return;
    setPageError(null);
    setBulkBusy(true);
    const result = await mutate({ type: 'SET_MENU_AVAILABILITY', role, itemIds, available });
    setBulkBusy(false);
    if (result.ok) setSelected([]);
    else setPageError(result.error ?? 'Could not update availability.');
  }

  async function toggleOrderingPause() {
    setPageError(null);
    setBulkBusy(true);
    const current = snapshot!.restaurant.settings;
    const result = await mutate({
      type: 'UPDATE_SETTINGS',
      role,
      settings: {
        ...current,
        operations: { ...current.operations, orderingPaused: !current.operations.orderingPaused },
      },
    });
    setBulkBusy(false);
    if (!result.ok) setPageError(result.error ?? 'Could not update ordering status.');
  }

  function toggleSelected(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));
  }

  async function saveGroup(group: CustomizationGroup) {
    setModalError(null);
    if (!group.name.trim()) { setModalError('Enter a group name.'); return; }
    setBusyId(group.id);
    const result = await mutate({ type: 'UPSERT_GROUP', role, group });
    setBusyId(null);
    if (result.ok) setEditingGroup(null);
    else setModalError(result.error ?? 'Could not save group.');
  }

  async function saveCategory(category: MenuCategory) {
    setModalError(null);
    if (!category.name.trim()) { setModalError('Enter a category name.'); return; }
    setBusyId(category.id);
    const result = await mutate({ type: 'UPSERT_CATEGORY', role, category });
    setBusyId(null);
    if (result.ok) setEditingCategory(null);
    else setModalError(result.error ?? 'Could not save category.');
  }

  const categoryName = (id: string) => snapshot.categories.find((category) => category.id === id)?.name ?? '—';

  async function savePairings() {
    setPageError(null);
    setPairBusy(true);
    const result = await mutate({ type: 'UPDATE_PAIRINGS', role, pairings: pairDraft });
    setPairBusy(false);
    if (result.ok) {
      setPairingsReady(false);
      pushToast({ tone: 'success', title: 'Pairings saved', description: 'The recommendation strip now uses these weights.' });
    } else {
      setPageError(result.error ?? 'Pairings could not be saved.');
    }
  }

  function addPairing() {
    const first = snapshot!.menuItems.find((item) => item.available);
    const second = snapshot!.menuItems.find((item) => item.available && item.id !== first?.id);
    if (!first || !second) return;
    setPairDraft((current) => [
      ...current,
      { menuItemId: first.id, recommendedMenuItemId: second.id, weight: 50, source: 'manual' },
    ]);
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Menu</h1>
          <p className="mt-1 text-sm text-muted">Items, categories and reusable customizations.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant={orderingPaused ? 'amber' : 'secondary'} disabled={bulkBusy} onClick={() => void toggleOrderingPause()}>
            {orderingPaused ? <PlayCircle size={16} /> : <PauseCircle size={16} />}
            {orderingPaused ? 'Resume ordering' : 'Pause ordering'}
          </Button>
          <Button onClick={newItem}><Plus size={16} /> Add item</Button>
        </div>
      </div>

      {orderingPaused && (
        <div className="mt-4 rounded-card border border-amber/50 bg-amber/15 px-4 py-3 text-sm text-[#7a551c]">
          <strong>Ordering is currently paused.</strong> Your item availability states are preserved; guests cannot submit new orders until resumed.
        </div>
      )}

      {pageError && (
        <p role="alert" className="mt-4 rounded-xl bg-terracotta/10 px-4 py-3 text-sm text-terracotta">
          {pageError}
        </p>
      )}

      <Tabs value={tab} onValueChange={setTab} className="mt-6">
        <TabsList>
          <TabsTrigger value="items">Items ({snapshot.menuItems.length})</TabsTrigger>
          <TabsTrigger value="groups">Customization groups ({snapshot.groups.length})</TabsTrigger>
          <TabsTrigger value="categories">Categories ({snapshot.categories.length})</TabsTrigger>
          <TabsTrigger value="pairings">Pairings ({snapshot.pairings.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="items">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div className="relative w-full max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" size={16} />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search menu items" className="tf-input h-11 pl-9" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" disabled={bulkBusy || items.length === 0} onClick={() => void setAvailability(items.map((item) => item.id), false)}>
                Mark all sold out
              </Button>
              <Button size="sm" variant="secondary" disabled={bulkBusy || items.length === 0} onClick={() => void setAvailability(items.map((item) => item.id), true)}>
                Mark all available
              </Button>
            </div>
          </div>

          {selected.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-forest/30 bg-accent/40 px-3 py-2 text-sm">
              <span className="font-semibold text-forestText">{selected.length} selected</span>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={bulkBusy} onClick={() => void setAvailability(selected, true)}>Set available</Button>
                <Button size="sm" variant="secondary" disabled={bulkBusy} onClick={() => void setAvailability(selected, false)}>Set unavailable</Button>
                <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Clear</Button>
              </div>
            </div>
          )}
          {items.length === 0 ? (
            <EmptyState title="No items found" description="Try another search or add a menu item." />
          ) : (
            <div className="overflow-x-auto rounded-card border border-line bg-card">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-line bg-surface/60 text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-3 py-3">
                      <input
                        type="checkbox"
                        aria-label="Select all visible menu items"
                        checked={items.length > 0 && items.every((item) => selected.includes(item.id))}
                        onChange={(event) => setSelected(event.target.checked ? items.map((item) => item.id) : [])}
                      />
                    </th>
                    <th className="px-4 py-3">Item</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Price</th>
                    <th className="px-4 py-3">Prep</th>
                    <th className="px-4 py-3">Available</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {items.map((item) => (
                    <tr key={item.id} className="hover:bg-accent/20">
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${item.name}`}
                          checked={selected.includes(item.id)}
                          onChange={() => toggleSelected(item.id)}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-ink">{item.name}</div>
                        <div className="text-xs text-muted">{item.description}</div>
                      </td>
                      <td className="px-4 py-3 text-muted">{categoryName(item.categoryId)}</td>
                      <td className="px-4 py-3 font-semibold text-ink"><Money paise={item.pricePaise} /></td>
                      <td className="px-4 py-3 text-muted">{item.preparationMinutes ? `${item.preparationMinutes} min` : '—'}</td>
                      <td className="px-4 py-3">
                        <Switch checked={item.available} onCheckedChange={() => void toggleItem(item)} aria-label={`Toggle availability for ${item.name}`} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => { setModalError(null); setEditingItem(item); }}><Pencil size={13} /> Edit</Button>
                          <Button size="sm" variant="ghost" onClick={() => void duplicateItem(item)} disabled={busyId === item.id} aria-label={`Duplicate ${item.name}`}><Copy size={13} /></Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(item)} disabled={busyId === item.id} aria-label={`Delete ${item.name}`}><Trash2 size={13} /></Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="groups">
          <div className="flex justify-end"><Button onClick={newGroup}><Plus size={16} /> Add group</Button></div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {snapshot.groups.map((group) => (
              <div key={group.id} className="rounded-card border border-line bg-card p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-ink">{group.name}</h3>
                    <p className="mt-1 text-xs text-muted">
                      {group.selectionType === 'single' ? 'Single select' : `Multiple · up to ${group.maxSelection}`} · {group.required ? 'Required' : 'Optional'}
                    </p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => { setModalError(null); setEditingGroup(group); }}><Pencil size={13} /></Button>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {group.options.map((option) => (
                    <span key={option.id} className={cn('rounded-full border px-2.5 py-1 text-xs', option.active ? 'border-line bg-surface text-ink' : 'border-line text-muted line-through')}>
                      {option.name}{option.priceModifierPaise !== 0 && ` ${option.priceModifierPaise > 0 ? '+' : '−'}${formatINR(Math.abs(option.priceModifierPaise))}`}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="categories">
          <div className="mb-4 flex justify-end">
            <Button onClick={newCategory}><Plus size={16} /> Add category</Button>
          </div>
          {sortedCategories.length === 0 ? (
            <EmptyState title="No categories yet" description="Add a category to organize your menu items.">
              <Button onClick={newCategory}>Add category</Button>
            </EmptyState>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {sortedCategories.map((category) => (
                <div key={category.id} className="rounded-card border border-line bg-card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-ink">{category.name}</h3>
                      <p className="mt-1 text-xs text-muted">
                        Sort {category.sortOrder} · {snapshot.menuItems.filter((item) => item.categoryId === category.id).length} items
                      </p>
                    </div>
                    <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold', category.active ? 'bg-accent text-forestText' : 'bg-[#eceae3] text-muted')}>
                      {category.active ? 'Active' : 'Hidden'}
                    </span>
                  </div>
                  <div className="mt-3 flex justify-end border-t border-line pt-2">
                    <Button size="sm" variant="ghost" onClick={() => { setModalError(null); setEditingCategory(category); }}>
                      <Pencil size={13} /> Edit
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="pairings">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <p className="max-w-xl text-sm text-muted">
              “Goes well with” links used by the customer recommendation strip. Manual pairs outrank category and
              co-occurrence pairs; curated specials in Settings still render first.
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={addPairing}><Plus size={16} /> Add pairing</Button>
              <Button disabled={pairBusy} onClick={() => void savePairings()}>
                <Link2 size={16} /> {pairBusy ? 'Saving…' : 'Save pairings'}
              </Button>
            </div>
          </div>
          {pairDraft.length === 0 ? (
            <EmptyState title="No pairings yet" description="Add a pairing to make the recommendation strip contextual.">
              <Button onClick={addPairing}>Add pairing</Button>
            </EmptyState>
          ) : (
            <div className="space-y-2">
              {pairDraft.map((pairing, index) => (
                <div key={`${pairing.menuItemId}-${pairing.recommendedMenuItemId}-${index}`} className="grid gap-2 rounded-xl border border-line bg-card p-3 sm:grid-cols-[1fr_1fr_auto_auto_auto] sm:items-end">
                  <label className="text-xs text-muted">
                    If they add
                    <select
                      className="tf-input mt-1"
                      value={pairing.menuItemId}
                      onChange={(event) => setPairDraft((current) => current.map((entry, i) => i === index ? { ...entry, menuItemId: event.target.value } : entry))}
                    >
                      {snapshot.menuItems.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                  <label className="text-xs text-muted">
                    Suggest
                    <select
                      className="tf-input mt-1"
                      value={pairing.recommendedMenuItemId}
                      onChange={(event) => setPairDraft((current) => current.map((entry, i) => i === index ? { ...entry, recommendedMenuItemId: event.target.value } : entry))}
                    >
                      {snapshot.menuItems.filter((item) => item.id !== pairing.menuItemId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                  <label className="text-xs text-muted">
                    Weight
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      className="mt-1 w-20"
                      value={pairing.weight}
                      onChange={(event) => setPairDraft((current) => current.map((entry, i) => i === index ? { ...entry, weight: Number(event.target.value) } : entry))}
                    />
                  </label>
                  <label className="text-xs text-muted">
                    Source
                    <select
                      className="tf-input mt-1"
                      value={pairing.source}
                      onChange={(event) => setPairDraft((current) => current.map((entry, i) => i === index ? { ...entry, source: event.target.value as PairingDraft['source'] } : entry))}
                    >
                      <option value="manual">Manual</option>
                      <option value="category">Category</option>
                      <option value="cooccurrence">Co-occurrence</option>
                    </select>
                  </label>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Remove pairing"
                    onClick={() => setPairDraft((current) => current.filter((_, i) => i !== index))}
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(editingItem)} onOpenChange={(open) => !open && setEditingItem(null)}>
        <DialogContent className="max-w-xl">
          <DialogTitle>{editingItem && snapshot.menuItems.some((item) => item.id === editingItem.id) ? 'Edit item' : 'Add menu item'}</DialogTitle>
          <DialogDescription>Prices are entered in rupees and stored as integer paise.</DialogDescription>
          {editingItem && (
            <ItemForm
              item={editingItem}
              categories={sortedCategories}
              groups={snapshot.groups}
              busy={busyId === editingItem.id}
              error={modalError}
              onChange={setEditingItem}
              onSave={(next) => void saveItem(next)}
              onCancel={() => setEditingItem(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editingGroup)} onOpenChange={(open) => !open && setEditingGroup(null)}>
        <DialogContent className="max-w-xl">
          <DialogTitle>{editingGroup && snapshot.groups.some((group) => group.id === editingGroup.id) ? 'Edit group' : 'Add customization group'}</DialogTitle>
          <DialogDescription>List options as “Name: price in rupees”, one per line. Use 0 for no extra charge.</DialogDescription>
          {editingGroup && (
            <GroupForm
              group={editingGroup}
              busy={busyId === editingGroup.id}
              error={modalError}
              onChange={setEditingGroup}
              onSave={(next) => void saveGroup(next)}
              onCancel={() => setEditingGroup(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editingCategory)} onOpenChange={(open) => !open && setEditingCategory(null)}>
        <DialogContent className="max-w-md">
          <DialogTitle>{editingCategory && snapshot.categories.some((c) => c.id === editingCategory.id) ? 'Edit category' : 'Add category'}</DialogTitle>
          <DialogDescription>Hidden categories remain saved but do not show in the guest filter tabs.</DialogDescription>
          {editingCategory && (
            <form
              className="mt-5 grid gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void saveCategory(editingCategory);
              }}
            >
              <div>
                <label className="tf-label" htmlFor="cat-name">Category name</label>
                <Input id="cat-name" value={editingCategory.name} onChange={(event) => setEditingCategory({ ...editingCategory, name: event.target.value })} required />
              </div>
              <div>
                <label className="tf-label" htmlFor="cat-sort">Sort order</label>
                <Input id="cat-sort" type="number" min="1" value={editingCategory.sortOrder} onChange={(event) => setEditingCategory({ ...editingCategory, sortOrder: Math.max(1, Number(event.target.value)) })} />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-line p-3">
                <span className="text-sm font-semibold text-ink">Active on customer menu</span>
                <Switch checked={editingCategory.active} onCheckedChange={(checked) => setEditingCategory({ ...editingCategory, active: checked })} />
              </div>
              {modalError && <p role="alert" className="rounded-xl bg-terracotta/10 px-3 py-2 text-sm text-terracotta">{modalError}</p>}
              <div className="flex justify-end gap-2 border-t border-line pt-4">
                <Button type="button" variant="ghost" onClick={() => setEditingCategory(null)}>Cancel</Button>
                <Button type="submit" disabled={busyId === editingCategory.id}>Save category</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(confirmDelete)} onOpenChange={(open) => !open && setConfirmDelete(null)}>
        <DialogContent className="max-w-md">
          <DialogTitle>Delete menu item?</DialogTitle>
          <DialogDescription>
            {confirmDelete
              ? `Delete “${confirmDelete.name}”? Items referenced by past orders cannot be deleted — mark them unavailable instead.`
              : ''}
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>Cancel</Button>
            {confirmDelete && (
              <Button variant="danger" disabled={busyId === confirmDelete.id} onClick={() => void deleteItem(confirmDelete)}>
                {busyId === confirmDelete.id ? 'Deleting…' : 'Delete item'}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ItemForm({
  item, categories, groups, busy, error, onChange, onSave, onCancel,
}: {
  item: MenuItem;
  categories: MenuCategory[];
  groups: CustomizationGroup[];
  busy: boolean;
  error: string | null;
  onChange: (item: MenuItem) => void;
  onSave: (item: MenuItem) => void;
  onCancel: () => void;
}) {
  const [rupees, setRupees] = useState(String(item.pricePaise / 100));
  return (
    <form
      className="mt-5 grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ ...item, pricePaise: Math.max(0, Math.round(Number(rupees || 0) * 100)) });
      }}
    >
      <div className="sm:col-span-2">
        <label className="tf-label" htmlFor="item-name">Name</label>
        <Input id="item-name" value={item.name} onChange={(event) => onChange({ ...item, name: event.target.value })} required />
      </div>
      <div className="sm:col-span-2">
        <label className="tf-label" htmlFor="item-description">Description</label>
        <Textarea id="item-description" value={item.description} onChange={(event) => onChange({ ...item, description: event.target.value })} />
      </div>
      <div>
        <label className="tf-label" htmlFor="item-price">Price (₹)</label>
        <Input id="item-price" type="number" min="1" step="1" value={rupees} onChange={(event) => setRupees(event.target.value)} required />
      </div>
      <div>
        <label className="tf-label" htmlFor="item-category">Category</label>
        <select id="item-category" className="tf-input" value={item.categoryId} onChange={(event) => onChange({ ...item, categoryId: event.target.value })}>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
      </div>
      <div>
        <label className="tf-label" htmlFor="item-prep">Preparation minutes</label>
        <Input id="item-prep" type="number" min="0" value={item.preparationMinutes ?? ''} onChange={(event) => onChange({ ...item, preparationMinutes: event.target.value ? Number(event.target.value) : null })} />
      </div>
      <div>
        <label className="tf-label" htmlFor="item-image">Image URL</label>
        <Input id="item-image" value={item.imageUrl} onChange={(event) => onChange({ ...item, imageUrl: event.target.value })} />
        <div className="mt-1.5 flex flex-wrap gap-1">
          {IMAGE_PRESETS.map((preset) => (
            <button
              key={preset.url}
              type="button"
              onClick={() => onChange({ ...item, imageUrl: preset.url })}
              className="rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] font-semibold text-muted hover:text-ink"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>
      <div className="sm:col-span-2">
        <div className="tf-label">Customization groups</div>
        <div className="flex flex-wrap gap-2">
          {groups.map((group) => {
            const active = item.groupIds.includes(group.id);
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => onChange({ ...item, groupIds: active ? item.groupIds.filter((id) => id !== group.id) : [...item.groupIds, group.id] })}
                className={cn('min-h-10 rounded-xl border px-3 text-xs font-semibold', active ? 'border-forest bg-forest text-white' : 'border-line bg-card text-muted')}
              >
                {group.name}
              </button>
            );
          })}
          {groups.length === 0 && <span className="text-xs text-muted">No groups configured yet.</span>}
        </div>
      </div>
      <div className="flex items-center justify-between rounded-xl border border-line p-3">
        <span className="text-sm font-semibold text-ink">Available on customer menu</span>
        <Switch checked={item.available} onCheckedChange={(checked) => onChange({ ...item, available: checked })} />
      </div>
      <div className="flex items-center justify-between rounded-xl border border-line p-3">
        <span className="text-sm font-semibold text-ink">Featured</span>
        <Switch checked={item.featured} onCheckedChange={(checked) => onChange({ ...item, featured: checked })} />
      </div>
      {error && <p role="alert" className="rounded-xl bg-terracotta/10 px-3 py-2 text-sm text-terracotta sm:col-span-2">{error}</p>}
      <div className="flex justify-end gap-2 border-t border-line pt-4 sm:col-span-2">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={busy}>Save item</Button>
      </div>
    </form>
  );
}

function GroupForm({
  group, busy, error, onChange, onSave, onCancel,
}: {
  group: CustomizationGroup;
  busy: boolean;
  error: string | null;
  onChange: (group: CustomizationGroup) => void;
  onSave: (group: CustomizationGroup) => void;
  onCancel: () => void;
}) {
  const optionText = group.options.map((option) => `${option.name}:${option.priceModifierPaise / 100}`).join('\n');
  const [text, setText] = useState(optionText);

  return (
    <form
      className="mt-5 grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const options = text.split('\n').map((line, index) => {
          const [name, price] = line.split(':').map((part) => part.trim());
          return {
            id: group.options[index]?.id ?? makeId('option'),
            groupId: group.id,
            name: name || `Option ${index + 1}`,
            priceModifierPaise: Math.round(Number(price || 0) * 100),
            sortOrder: index + 1,
            active: true,
          };
        }).filter((option) => Boolean(option.name));
        onSave({ ...group, options });
      }}
    >
      <div>
        <label className="tf-label" htmlFor="group-name">Group name</label>
        <Input id="group-name" value={group.name} onChange={(event) => onChange({ ...group, name: event.target.value })} required />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="tf-label" htmlFor="group-type">Selection type</label>
          <select id="group-type" className="tf-input" value={group.selectionType} onChange={(event) => onChange({ ...group, selectionType: event.target.value as 'single' | 'multiple', maxSelection: event.target.value === 'single' ? 1 : Math.max(1, group.maxSelection) })}>
            <option value="single">Single</option>
            <option value="multiple">Multiple</option>
          </select>
        </div>
        <div>
          <label className="tf-label" htmlFor="group-max">Maximum selections</label>
          <Input id="group-max" type="number" min="1" value={group.maxSelection} onChange={(event) => onChange({ ...group, maxSelection: Math.max(1, Number(event.target.value)) })} />
        </div>
      </div>
      <div className="flex items-center justify-between rounded-xl border border-line p-3">
        <span className="text-sm font-semibold text-ink">Required</span>
        <Switch checked={group.required} onCheckedChange={(checked) => onChange({ ...group, required: checked, minSelection: checked ? Math.max(1, group.minSelection) : 0 })} />
      </div>
      <div>
        <label className="tf-label" htmlFor="group-options">Options (one per line)</label>
        <Textarea id="group-options" value={text} onChange={(event) => setText(event.target.value)} placeholder={'Mild:0\nExtra cheese:30'} />
      </div>
      {error && <p role="alert" className="rounded-xl bg-terracotta/10 px-3 py-2 text-sm text-terracotta">{error}</p>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={busy}>Save group</Button>
      </div>
    </form>
  );
}
