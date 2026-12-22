import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { Input, Label, Button, styles as ui } from './ui';
import Select from './Select';
import { colors } from '../theme';
import { money } from '../utils/format';
import { blankLine, blankSection, lineAmount, computeTotal, usesManualTotal, pumpsMl } from '../utils/lineItems';

// Item lines (item · quantity · unit · rate → amount), grouped by crop for farm expenses.
// sections: [{ key, crop, lines: [{ key, itemId, itemName, qty, unit, rate, amount }] }]
// entry: how item lines are entered — 'qty' (quantity × rate), 'rate' (rate & amount) or 'amount' (amount only)
export default function LineItems({ sections, onChange, itemOptions = [], itemWord = 'item', mode = 'item', units, crops = [], showCrops, lockFirstCrop, manualTotal = '', onManualTotal, entry = 'qty' }) {
  if (mode === 'amount') {
    return <Input label="Amount (₹) *" value={manualTotal} onChangeText={onManualTotal} keyboardType="decimal-pad" placeholder="e.g. 2450" />;
  }
  if (mode === 'text') {
    const first = sections[0];
    const line = first.lines[0];
    const setText = (v) => onChange([{ ...first, lines: [{ ...line, itemName: v }] }, ...sections.slice(1)]);
    return (
      <>
        <Input label="What is needed? *" value={line.itemName} onChangeText={setText} multiline placeholder="e.g. 4 notebooks, 2 pens, geometry box, drawing book" />
        <Input label="Amount (₹, optional)" value={manualTotal} onChangeText={onManualTotal} keyboardType="decimal-pad" placeholder="leave blank if not known" />
      </>
    );
  }
  const manual = usesManualTotal(mode, sections);
  const update = (si, fn) => onChange(sections.map((s, i) => (i === si ? fn(s) : s)));
  const updateLine = (si, li, patch) => update(si, (s) => ({ ...s, lines: s.lines.map((l, j) => (j === li ? { ...l, ...patch } : l)) }));
  const cropOptions = [{ key: '__none', label: 'No specific crop' }, ...crops.map((c) => ({ key: c.id, label: `${c.cropName} · ${c.farmCode}`, icon: 'leaf-outline' }))];
  const Word = itemWord.charAt(0).toUpperCase() + itemWord.slice(1);

  return (
    <View>
      {sections.map((s, si) => (
        <View key={s.key} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, marginBottom: 12, backgroundColor: '#FAFCFB' }}>
          {showCrops ? (
            <>
              <View style={[ui.row, { justifyContent: 'space-between', marginBottom: 6 }]}>
                <Text style={{ fontWeight: '700', color: colors.primaryDark }}>
                  <Ionicons name="leaf" size={14} /> Crop {sections.length > 1 ? si + 1 : ''}
                </Text>
                {sections.length > 1 && !(lockFirstCrop && si === 0) ? (
                  <TouchableOpacity onPress={() => onChange(sections.filter((_, i) => i !== si))} hitSlop={10}>
                    <Text style={{ color: colors.danger, fontSize: 13 }}>Remove crop</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              {lockFirstCrop && si === 0 && s.crop ? (
                <Text style={{ color: colors.text, marginBottom: 10 }}>
                  {s.crop.cropName} · {s.crop.farmName} ({s.crop.farmCode})
                </Text>
              ) : crops.length ? (
                <Select
                  value={s.crop ? s.crop.id : '__none'}
                  options={cropOptions.map((o) => ({ ...o, sub: o.key === '__none' ? undefined : crops.find((c) => c.id === o.key)?.farmName }))}
                  onChange={(k) => update(si, (x) => ({ ...x, crop: k === '__none' ? null : crops.find((c) => c.id === k) }))}
                  placeholder="Select crop"
                />
              ) : (
                <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 8 }}>No growing crops registered.</Text>
              )}
            </>
          ) : null}

          {s.lines.map((l, li) => {
            const common = {
              l,
              n: s.lines.length > 1 ? li + 1 : '',
              first: li === 0,
              onPatch: (patch) => updateLine(si, li, patch),
              onRemove: s.lines.length > 1 ? () => update(si, (x) => ({ ...x, lines: x.lines.filter((_, j) => j !== li) })) : null,
            };
            if (mode === 'labour') return <LabourLine key={l.key} {...common} workOptions={itemOptions} />;
            if (mode === 'pumps') return <PumpLine key={l.key} {...common} options={itemOptions} word={itemWord} />;
            if (mode === 'goods' || mode === 'goodsQty') return <GoodsLine key={l.key} {...common} withRate={mode === 'goods'} units={units} />;
            if (entry === 'rate' || entry === 'amount') return <PriceLine key={l.key} {...common} options={itemOptions} word={itemWord} units={units} withRate={entry === 'rate'} />;
            return <ItemLine key={l.key} {...common} options={itemOptions} word={itemWord} units={units} />;
          })}

          <Button
            small
            variant="light"
            icon={mode === 'labour' ? 'person-add-outline' : 'add'}
            title={mode === 'labour' ? 'Add labour' : `Add another ${itemWord}`}
            onPress={() => update(si, (x) => ({ ...x, lines: [...x.lines, mode === 'labour' ? { ...blankLine(), unit: 'days' } : blankLine()] }))}
            style={{ alignSelf: 'flex-start', marginTop: 4 }}
          />
        </View>
      ))}

      {showCrops && crops.length ? (
        <Button small variant="outline" icon="leaf-outline" title="Add another crop" onPress={() => onChange([...sections, blankSection()])} style={{ alignSelf: 'flex-start', marginBottom: 12 }} />
      ) : null}

      {manual ? (
        <Input
          label={mode === 'pumps' ? 'Estimated amount (₹, optional)' : 'Total amount (₹) *'}
          value={manualTotal}
          onChangeText={onManualTotal}
          keyboardType="decimal-pad"
          placeholder={mode === 'pumps' ? 'leave blank if not known; paid amount is added later' : mode === 'goods' ? 'some items have no rate: enter the bill total' : 'total for all items'}
        />
      ) : null}
      <View style={[ui.row, { justifyContent: 'space-between', backgroundColor: colors.primaryLight, borderRadius: 10, padding: 12, marginBottom: 14 }]}>
        <Text style={{ fontWeight: '700', color: colors.primaryDark }}>Total</Text>
        <Text style={{ fontWeight: '800', color: colors.primaryDark, fontSize: 18 }}>
          {mode === 'pumps' && !(Number(manualTotal) > 0) ? 'As per bill' : money(computeTotal(sections, mode, manualTotal))}
        </Text>
      </View>
    </View>
  );
}

// One labourer: name · work done (admin list) · charge per day × days worked
function LabourLine({ l, n, first, workOptions, onPatch, onRemove }) {
  const auto = Number(l.qty) > 0 && Number(l.rate) > 0;
  return (
    <View style={{ borderTopWidth: first ? 0 : 1, borderTopColor: colors.border, paddingTop: first ? 0 : 10, marginTop: first ? 0 : 4 }}>
      <View style={[ui.row, { justifyContent: 'space-between' }]}>
        <Label>
          <Ionicons name="person-outline" size={13} /> Labour {n}
        </Label>
        {onRemove ? (
          <TouchableOpacity onPress={onRemove} hitSlop={10}>
            <Ionicons name="close-circle-outline" size={20} color={colors.danger} />
          </TouchableOpacity>
        ) : null}
      </View>
      <Input label="Labour name *" value={l.itemName} onChangeText={(v) => onPatch({ itemName: v, itemId: null, unit: 'days' })} placeholder="e.g. Ramesh" />
      {workOptions.length ? (
        <Select
          label="Work done *"
          value={l.workId || (l.workOther || l.workName ? '__other' : null)}
          options={[...workOptions, { key: '__other', label: 'Other (type the work)', icon: 'create-outline' }]}
          onChange={(k) =>
            onPatch(k === '__other' ? { workId: null, workName: '', workOther: true } : { workId: k, workName: workOptions.find((o) => o.key === k).label, workOther: false })
          }
          placeholder="Select work"
        />
      ) : null}
      {!l.workId && (!workOptions.length || l.workOther || l.workName) ? (
        <Input
          label={workOptions.length ? undefined : 'Work done *'}
          value={l.workName}
          onChangeText={(v) => onPatch({ workName: v, workId: null })}
          placeholder="e.g. Weeding, Picking"
        />
      ) : null}
      <View style={ui.row}>
        <View style={{ flex: 1, marginRight: 6 }}>
          <Input label="Charge per day (₹)" value={l.rate} onChangeText={(v) => onPatch({ rate: v, unit: 'days' })} keyboardType="decimal-pad" placeholder="e.g. 400" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="Days worked" value={l.qty} onChangeText={(v) => onPatch({ qty: v, unit: 'days' })} keyboardType="decimal-pad" placeholder="e.g. 5" />
        </View>
      </View>
      {auto ? (
        <Text style={{ color: colors.primaryDark, fontWeight: '700', marginTop: -6, marginBottom: 10 }}>
          {money(l.rate)} × {l.qty} day{Number(l.qty) === 1 ? '' : 's'} = {money(lineAmount(l))}
        </Text>
      ) : (
        <Input label="Amount (₹)" value={l.amount} onChangeText={(v) => onPatch({ amount: v })} keyboardType="decimal-pad" placeholder="or enter charge and days above" />
      )}
    </View>
  );
}

function LineHead({ title, onRemove }) {
  return (
    <View style={[ui.row, { justifyContent: 'space-between' }]}>
      <Label>{title}</Label>
      {onRemove ? (
        <TouchableOpacity onPress={onRemove} hitSlop={10}>
          <Ionicons name="close-circle-outline" size={20} color={colors.danger} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
const lineWrap = (first) => ({ borderTopWidth: first ? 0 : 1, borderTopColor: colors.border, paddingTop: first ? 0 : 10, marginTop: first ? 0 : 4 });
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);

// Dropdown of admin items (+ "Other"), or a text box when there is no list
function ItemPicker({ l, options, word, onPatch }) {
  return (
    <>
      {options.length ? (
        <Select
          value={l.itemId || (l.otherMode || l.itemName ? '__other' : null)}
          options={[...options, { key: '__other', label: 'Other (type a name)', icon: 'create-outline' }]}
          onChange={(k) => {
            if (k === '__other') return onPatch({ itemId: null, itemName: '', otherMode: true });
            const o = options.find((x) => x.key === k);
            // fertilizer: fill the admin's default rate and unit
            onPatch({ itemId: k, itemName: o.label, otherMode: false, ...(o.defaultRate ? { rate: String(o.defaultRate) } : {}), ...(o.unit ? { unit: o.unit } : {}) });
          }}
          placeholder={`Select ${word}`}
        />
      ) : null}
      {!l.itemId && (!options.length || l.otherMode || l.itemName) ? (
        <Input value={l.itemName} onChangeText={(v) => onPatch({ itemName: v, itemId: null })} placeholder={options.length ? `Type the ${word} name` : `${cap(word)} name`} />
      ) : null}
    </>
  );
}

// item · quantity · unit · rate → amount
function ItemLine({ l, n, first, options, word, units, onPatch, onRemove }) {
  const auto = Number(l.qty) > 0 && Number(l.rate) > 0;
  return (
    <View style={lineWrap(first)}>
      <LineHead title={`${cap(word)} ${n} *`} onRemove={onRemove} />
      <ItemPicker l={l} options={options} word={word} onPatch={onPatch} />
      <View style={ui.row}>
        <View style={{ flex: 1, marginRight: 6 }}>
          <Input label="Quantity" value={l.qty} onChangeText={(v) => onPatch({ qty: v })} keyboardType="decimal-pad" placeholder="e.g. 10" />
        </View>
        <View style={{ flex: 1, marginRight: units ? 0 : 6 }}>
          {units ? (
            <Select label="Unit" value={l.unit || null} options={units} onChange={(k) => onPatch({ unit: k })} placeholder="Unit" />
          ) : (
            <Input label="Unit" value={l.unit} onChangeText={(v) => onPatch({ unit: v })} placeholder="acre / hour" />
          )}
        </View>
        {!units ? (
          <View style={{ flex: 1 }}>
            <Input label="Rate (₹)" value={l.rate} onChangeText={(v) => onPatch({ rate: v })} keyboardType="decimal-pad" placeholder="optional" />
          </View>
        ) : null}
      </View>
      {units ? <Input label={`Rate per ${l.unit || 'unit'} (₹)`} value={l.rate} onChangeText={(v) => onPatch({ rate: v })} keyboardType="decimal-pad" placeholder="optional" /> : null}
      {auto ? (
        <Text style={{ color: colors.primaryDark, fontWeight: '700', marginTop: -6, marginBottom: 10 }}>
          {l.qty} × {money(l.rate)} = {money(lineAmount(l))}
        </Text>
      ) : (
        <Input label="Amount (₹)" value={l.amount} onChangeText={(v) => onPatch({ amount: v })} keyboardType="decimal-pad" placeholder="or enter quantity and rate above" />
      )}
    </View>
  );
}

// Item with only an amount ('amount'), or a rate and the amount ('rate') — no quantity
function PriceLine({ l, n, first, options, word, units, withRate, onPatch, onRemove }) {
  return (
    <View style={lineWrap(first)}>
      <LineHead title={`${cap(word)} ${n} *`} onRemove={onRemove} />
      <ItemPicker l={l} options={options} word={word} onPatch={onPatch} />
      {withRate ? (
        <View style={ui.row}>
          <View style={{ flex: 1, marginRight: 6 }}>
            <Input label={`Rate (₹${l.unit ? ' per ' + l.unit : ''})`} value={l.rate} onChangeText={(v) => onPatch({ rate: v, qty: '' })} keyboardType="decimal-pad" placeholder="e.g. 120" />
          </View>
          <View style={{ flex: 1 }}>
            {units ? (
              <Select label="Unit" value={l.unit || null} options={units} onChange={(k) => onPatch({ unit: k })} placeholder="Unit" />
            ) : (
              <Input label="Unit" value={l.unit} onChangeText={(v) => onPatch({ unit: v })} placeholder="optional" />
            )}
          </View>
        </View>
      ) : null}
      <Input label="Amount (₹) *" value={l.amount} onChangeText={(v) => onPatch({ amount: v, qty: '' })} keyboardType="decimal-pad" placeholder="e.g. 2450" />
    </View>
  );
}

// Groceries / clothing: typed item + quantity (+ unit, optional rate)
function GoodsLine({ l, n, first, withRate, units, onPatch, onRemove }) {
  const auto = withRate && Number(l.qty) > 0 && Number(l.rate) > 0;
  return (
    <View style={lineWrap(first)}>
      <LineHead title={`Item ${n} *`} onRemove={onRemove} />
      <Input value={l.itemName} onChangeText={(v) => onPatch({ itemName: v })} placeholder="e.g. Rice, Sugar, Shirt" />
      <View style={ui.row}>
        <View style={{ flex: 1, marginRight: withRate || units ? 6 : 0 }}>
          <Input label="Quantity *" value={l.qty} onChangeText={(v) => onPatch({ qty: v })} keyboardType="decimal-pad" placeholder="e.g. 5" />
        </View>
        {units ? (
          <View style={{ flex: 1, marginRight: withRate ? 6 : 0 }}>
            <Select label="Unit" value={l.unit || null} options={units} onChange={(k) => onPatch({ unit: k })} placeholder="Unit" />
          </View>
        ) : null}
        {withRate ? (
          <View style={{ flex: 1 }}>
            <Input label="Rate (₹, optional)" value={l.rate} onChangeText={(v) => onPatch({ rate: v })} keyboardType="decimal-pad" />
          </View>
        ) : null}
      </View>
      {auto ? (
        <Text style={{ color: colors.primaryDark, fontWeight: '700', marginTop: -6, marginBottom: 10 }}>
          {l.qty} × {money(l.rate)} = {money(lineAmount(l))}
        </Text>
      ) : null}
    </View>
  );
}

// Insecticide: pumps × ml per pump = total ml
function PumpLine({ l, n, first, options, word, onPatch, onRemove }) {
  const ml = pumpsMl(l);
  return (
    <View style={lineWrap(first)}>
      <LineHead title={`${cap(word)} ${n} *`} onRemove={onRemove} />
      <ItemPicker l={l} options={options} word={word} onPatch={onPatch} />
      <View style={ui.row}>
        <View style={{ flex: 1, marginRight: 6 }}>
          <Input label="Number of pumps" value={l.pumps} onChangeText={(v) => onPatch({ pumps: v })} keyboardType="decimal-pad" placeholder="e.g. 10" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="ml per pump" value={l.mlPerPump} onChangeText={(v) => onPatch({ mlPerPump: v })} keyboardType="decimal-pad" placeholder="e.g. 30" />
        </View>
      </View>
      {ml ? (
        <Text style={{ color: colors.primaryDark, fontWeight: '700', marginTop: -6, marginBottom: 10 }}>
          {l.pumps} pumps × {l.mlPerPump} ml = {ml} ml{ml >= 1000 ? ` (${Math.round(ml / 10) / 100} litre)` : ''}
        </Text>
      ) : null}
    </View>
  );
}
