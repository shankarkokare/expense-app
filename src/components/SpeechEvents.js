// Passes speech-recognition events to services/voice for every screen that listens (always mounted)
import { useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { recognitionEvents } from '../services/voice';

export default function SpeechEvents() {
  useSpeechRecognitionEvent('start', () => recognitionEvents.start());
  useSpeechRecognitionEvent('result', (e) => recognitionEvents.result(e));
  useSpeechRecognitionEvent('error', (e) => recognitionEvents.error(e));
  useSpeechRecognitionEvent('end', () => recognitionEvents.end());
  return null;
}
