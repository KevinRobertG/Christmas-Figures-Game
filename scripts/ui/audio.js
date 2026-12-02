import { getSoundEnabled, setSoundEnabled } from "../core/storage.js";

let audioContext;

export function isSoundEnabled() {
  return getSoundEnabled();
}

export function toggleSound() {
  const enabled = !getSoundEnabled();
  setSoundEnabled(enabled);
  return enabled;
}

export function playCollectTone() {
  if (!getSoundEnabled()) return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  audioContext ||= new AudioContextClass();
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(660, audioContext.currentTime);
  oscillator.frequency.exponentialRampToValueAtTime(990, audioContext.currentTime + 0.11);
  gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.08, audioContext.currentTime + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.22);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + 0.23);
}
