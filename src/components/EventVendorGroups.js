// Event expenses grouped by vendor (Option A): totals on top, one card per vendor that opens to its expenses
import React, { useState } from 'react';
import { View, TouchableOpacity, Alert, Linking } from 'react-native';
import { Text } from '../i18n/Text';
import { Ionicons } from '@expo/vector-icons';
import { useVendors } from '../hooks';
import { colors, STATUS } from '../theme';
import { money, fmtDate, toWaPhone, expTitle } from '../utils/format';
import { voiceCall } from '../utils/call';
import { vendorTotals, shareVendorStatement } from '../utils/eventReportPdf';

const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
const TINTS = ['#1B7F5A', '#2D6CDF', '#E65100', '#7B1FA2', '#00838F', '#C2185B', '#5D4037'];

export default function EventVendorGroups({ ev, expenses, onOpen, preparedBy }) {
  const vendors = useVendors() || [];
  const [open, setOpen] = useState(null);
  const groups = {};
  expenses.forEach((e) => {
    const k = e.vendorId || (e.vendorName && e.vendorName !== 'No vendor' ? 'n:' + e.vendorName.toLowerCase() : '__none');
    (groups[k] = groups[k] || { key: k, name: k === '__none' ? 'No vendor' : e.vendorName, vendorId: e.vendorId || null, list: [] }).list.push(e);
  });
  const rows = Object.values(groups)
    .map((g) => ({ ...g, t: vendorTotals(g.list), phone: (vendors.find((v) => v.id === g.vendorId) || {}).phone || '' }))
    .sort((a, b) => (a.key === '__none') - (b.key === '__none') || b.t.total - a.t.total);
  const all = vendorTotals(expenses);

  const statement = async (g, wa) => {
    try {
      if (wa) {
        const ph = toWaPhone(g.phone);
        const lines = [`*${g.name}* · ${ev.name}`, `Total: ${money(g.t.total)}`, `Paid: ${money(g.t.paid)}`, `Pending: ${money(g.t.pending)}`, '', ...g.list.filter((e) => !['rejected', 'cancelled'].includes(e.status)).map((e) => `• ${fmtDate(e.expenseDate)} ${expTitle(e)}: ${money(e.amount)} (${(STATUS[e.status] || {}).label || e.status})`)];
        const url = `whatsapp://send?${ph ? 'phone=' + ph + '&' : ''}text=${encodeURIComponent(lines.join('\n'))}`;
        await Linking.openURL(url).catch(() => Alert.alert('WhatsApp', 'WhatsApp is not installed on this phone.'));
      } else await shareVendorStatement(ev, g.name, g.list, { preparedBy });
    } catch (err) {
      Alert.alert('Could not share', err.message);
    }
  };

  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
        {[
          ['Total', all.total, colors.text],
          ['Paid', all.paid, '#1B7F5A'],
          ['Pending', all.pending, all.pending > 0.5 ? '#C62828' : '#1B7F5A'],
        ].map(([l, v, c]) => (
          <View key={l} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 14, padding: 10, borderWidth: 1, borderColor: '#E3E7E4' }}>
            <Text style={{ fontSize: 11, color: colors.muted, fontWeight: '700' }}>{l}</Text>
            <Text style={{ fontSize: 15, fontWeight: '800', color: c }} numberOfLines={1}>{money(v)}</Text>
          </View>
        ))}
      </View>
      <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 8 }}>{rows.length} vendor{rows.length === 1 ? '' : 's'} · approved expenses counted</Text>
      {rows.map((g, gi) => {
        const isOpen = open === g.key;
        const pct = g.t.total > 0 ? Math.min(1, g.t.paid / g.t.total) : 0;
        const tint = g.key === '__none' ? '#9AA39F' : TINTS[gi % TINTS.length];
        return (
          <View key={g.key} style={{ backgroundColor: '#fff', borderRadius: 16, marginBottom: 10, borderWidth: 1, borderColor: isOpen ? tint : '#E3E7E4', overflow: 'hidden' }}>
            <TouchableOpacity activeOpacity={0.85} onPress={() => setOpen(isOpen ? null : g.key)} style={{ padding: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: tint, alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
                  {g.key === '__none' ? <Ionicons name="help" size={18} color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '800' }}>{initials(g.name)}</Text>}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '800', color: colors.text, fontSize: 15 }} numberOfLines={1}>{g.name}</Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    {g.t.count} expense{g.t.count === 1 ? '' : 's'} · paid {money(g.t.paid)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontWeight: '800', color: colors.text, fontSize: 15 }}>{money(g.t.total)}</Text>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: g.t.pending > 0.5 ? '#C62828' : '#1B7F5A' }}>{g.t.pending > 0.5 ? `${money(g.t.pending)} pending` : g.t.total > 0 ? 'All paid' : g.t.waiting ? 'Awaiting approval' : '—'}</Text>
                </View>
                <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} style={{ marginLeft: 6 }} />
              </View>
              <View style={{ height: 6, backgroundColor: '#EEF1EF', borderRadius: 3, marginTop: 10, overflow: 'hidden' }}>
                <View style={{ width: `${Math.round(pct * 100)}%`, height: 6, backgroundColor: tint }} />
              </View>
            </TouchableOpacity>
            {isOpen ? (
              <View style={{ borderTopWidth: 1, borderTopColor: '#EEF1EF', paddingHorizontal: 12, paddingBottom: 12 }}>
                {g.list
                  .slice()
                  .sort((a, b) => (b.expenseDate || '').localeCompare(a.expenseDate || ''))
                  .map((e) => {
                    const st = STATUS[e.status] || {};
                    const off = ['rejected', 'cancelled'].includes(e.status);
                    return (
                      <TouchableOpacity key={e.id} onPress={() => onOpen(e)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F3F5F4' }}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: off ? colors.muted : colors.text, fontWeight: '700', textDecorationLine: off ? 'line-through' : 'none' }} numberOfLines={1}>{expTitle(e)}</Text>
                          <Text style={{ color: colors.muted, fontSize: 11 }}>{fmtDate(e.expenseDate)}{e.status === 'partial' ? ` · paid ${money(e.paidAmount || 0)}` : ''}</Text>
                        </View>
                        <View style={{ backgroundColor: (st.color || '#888') + '1A', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, marginRight: 8 }}>
                          <Text style={{ fontSize: 10, fontWeight: '800', color: st.color || colors.muted }}>{st.label || e.status}</Text>
                        </View>
                        <Text style={{ fontWeight: '800', color: colors.text }}>{money(e.amount)}</Text>
                      </TouchableOpacity>
                    );
                  })}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                  {g.key !== '__none' ? (
                    <TouchableOpacity onPress={() => voiceCall(g.phone, g.name)} style={pill('#E9F7EF')}>
                      <Ionicons name="call" size={14} color="#1B7F5A" />
                      <Text style={pillText('#1B7F5A')}>Call</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity onPress={() => statement(g, false)} style={pill('#EAF1FD')}>
                    <Ionicons name="document-text-outline" size={14} color="#2D6CDF" />
                    <Text style={pillText('#2D6CDF')}>Statement PDF</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => statement(g, true)} style={pill('#E8F8EE')}>
                    <Ionicons name="logo-whatsapp" size={14} color="#128C7E" />
                    <Text style={pillText('#128C7E')}>WhatsApp</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
const pill = (bg) => ({ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: bg, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 });
const pillText = (c) => ({ color: c, fontWeight: '800', fontSize: 12 });
