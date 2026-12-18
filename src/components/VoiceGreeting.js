import { useEffect, useRef } from 'react';
import { useExpenses, useBankTxns, useSettlements, useFundTxns } from '../hooks';
import { summaryMr, speakMr, isVoiceMuted, alreadyGreetedToday, markGreetedToday } from '../services/voice';

// First time the app opens each day: greeting + what is pending, spoken in Marathi
export default function VoiceGreeting({ profile }) {
  const expenses = useExpenses(profile);
  const bankTxns = useBankTxns(profile);
  const settlements = useSettlements(profile);
  const fundTxns = useFundTxns(profile);
  const done = useRef(false);
  const timer = useRef(null);
  // stop a pending greeting only when leaving (e.g. logout), not when the lists update
  useEffect(() => () => timer.current && clearTimeout(timer.current), []);

  useEffect(() => {
    if (done.current || !expenses || !bankTxns || !settlements || !fundTxns) return;
    done.current = true;
    (async () => {
      try {
        if ((await isVoiceMuted(profile.id)) || (await alreadyGreetedToday(profile.id))) return;
        await markGreetedToday(profile.id);
        const text = summaryMr(profile, { expenses, bankTxns, settlements, fundTxns });
        timer.current = setTimeout(() => speakMr(text).catch(() => {}), 1200);
      } catch (e) {
        console.warn('Voice greeting failed', e);
      }
    })();
  }, [expenses, bankTxns, settlements, fundTxns, profile]);

  return null;
}
