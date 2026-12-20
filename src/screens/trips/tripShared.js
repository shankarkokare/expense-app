export const TEAL = '#0E7C9C';
export const TRIP_TYPES = [
  { key: 'Personal', icon: 'person', color: '#7B4DD6' },
  { key: 'Family', icon: 'people', color: TEAL },
  { key: 'Business', icon: 'briefcase', color: '#E8710A' },
];
export const typeOf = (k) => TRIP_TYPES.find((t) => t.key === k) || TRIP_TYPES[1];
export const TRIP_CATS = [
  { key: 'food', label: 'Food', icon: 'restaurant', color: '#E8710A' },
  { key: 'stay', label: 'Stay', icon: 'bed', color: TEAL },
  { key: 'travel', label: 'Travel', icon: 'car', color: '#2D6CDF' },
  { key: 'tickets', label: 'Tickets', icon: 'ticket', color: '#7B4DD6' },
  { key: 'shopping', label: 'Shopping', icon: 'bag-handle', color: '#D81B60' },
  { key: 'other', label: 'Other', icon: 'ellipsis-horizontal', color: '#6B7570' },
];
export const catOf = (k) => TRIP_CATS.find((c) => c.key === k) || TRIP_CATS[5];
export const AV = ['#2D6CDF', '#D81B60', '#E8710A', '#0E8C6A', '#7B4DD6', '#0288D1', '#C0392B', '#6D4C41'];
export const initials = (n) =>
  (n || '?')
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
export const colorOf = (people, id) => AV[Math.max(0, people.findIndex((p) => p.id === id)) % AV.length];
