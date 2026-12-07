import { useToast } from '../Toast';
import { Platform } from 'react-native';
import { googleBrowserError } from '../googleSignIn';
import { useLoading } from '../LoadingOverlay';
import { useEffect, useRef, useState } from 'react';

export function useAppFeedback() {
  const [busyRoutes, setBusyRoutes] = useState<string[]>([]), [pulling, setPulling] = useState(false), [feedback,
    setFeedback] = useState(() => ({ text: Platform.OS === 'web' ? googleBrowserError(window.location.search) : '',
    tone: 'error' as 'info' | 'success' | 'warning' | 'error' }));
  const submissions = useRef(new Set<string>()), busy = busyRoutes.length > 0;
  const [reading, setReading] = useState(0);
  // Background reads keep cached screens usable; only foreground waits own the overlay.
  const startLoading = useLoading(busy || pulling);
  const opening = useRef<object | null>(null);
  const openRequests = useRef(new Map<string, { route: unknown; promise: Promise<unknown> }>());
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const notice = feedback.text;
  const showFeedback = useToast();
  useEffect(() => { if (feedback.text) showFeedback(feedback.text, feedback.tone !== 'success'); }, [feedback, showFeedback]);
  const setNotice = (text: string, tone: typeof feedback.tone = 'info') => setFeedback({ text, tone });
  return {
    busyRoutes, setBusyRoutes, pulling, setPulling, feedback, submissions, busy, reading, setReading, startLoading, opening, openRequests,
    feedbackOpen, setFeedbackOpen, notice, setNotice,
  };
}
