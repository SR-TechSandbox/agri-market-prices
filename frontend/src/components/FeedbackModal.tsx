import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { submitFeedback } from '../services/api';
import { FeedbackCategory } from '../types';

interface FeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const FEEDBACK_CATEGORIES: FeedbackCategory[] = [
  'Feature Request',
  'UI / Mobile Experience',
  'Mandi / Crop Coverage',
  'Other',
];

const MAX_MESSAGE_LENGTH = 500;
const TEN_DIGIT_PHONE_RE = /(?:^|\D)(?:\+91[\s-]?)?\d{10}(?:\D|$)/;
const EMAIL_ADDRESS_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

function getSpeechRecognitionConstructor(): (new () => any) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as Record<string, any>;
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export const FeedbackModal: React.FC<FeedbackModalProps> = ({ isOpen, onClose }) => {
  const [category, setCategory] = useState<FeedbackCategory>('Feature Request');
  const [message, setMessage] = useState<string>('');
  const [isListening, setIsListening] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<boolean>(false);

  const recognitionRef = useRef<any>(null);
  const speechSupported = Boolean(getSpeechRecognitionConstructor());
  const hasContactDetails =
    TEN_DIGIT_PHONE_RE.test(message) || EMAIL_ADDRESS_RE.test(message);

  const stopSpeechRecognition = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors if already ended
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopSpeechRecognition();
    }
    return () => {
      stopSpeechRecognition();
    };
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const handleToggleSpeech = () => {
    if (isListening) {
      stopSpeechRecognition();
      return;
    }

    const SpeechRecognitionCtor = getSpeechRecognitionConstructor();
    if (!SpeechRecognitionCtor) return;

    setError(null);

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event: any) => {
        const transcriptParts: string[] = [];
        for (let i = event.resultIndex ?? 0; i < (event.results?.length ?? 0); i++) {
          const item = event.results[i];
          if (item && item[0]?.transcript) {
            transcriptParts.push(String(item[0].transcript).trim());
          }
        }
        const spokenText = transcriptParts.join(' ').trim();
        if (spokenText) {
          setMessage((prev) => {
            const combined = prev.trim() ? `${prev.trim()} ${spokenText}` : spokenText;
            return combined.slice(0, MAX_MESSAGE_LENGTH);
          });
        }
      };

      recognition.onerror = (event: any) => {
        const errCode = event?.error;
        if (errCode && errCode !== 'aborted') {
          setError('Could not capture speech. Please check microphone permissions or type your feedback.');
        }
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setError('Speech recognition could not be started in this browser.');
      setIsListening(false);
      recognitionRef.current = null;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) {
      setError('Please enter your feedback message before submitting.');
      return;
    }

    stopSpeechRecognition();

    try {
      setSubmitting(true);
      setError(null);
      await submitFeedback({
        category,
        message: trimmed.slice(0, MAX_MESSAGE_LENGTH),
      });
      setSubmitted(true);
      setMessage('');
    } catch (err: any) {
      setError(err.message || 'Failed to submit feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    stopSpeechRecognition();
    setError(null);
    setSubmitted(false);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-modal-title"
    >
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-emerald-100 overflow-hidden">
        {/* Modal Header */}
        <div className="bg-emerald-800 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="h-5 w-5 text-emerald-200" />
            <h2 id="feedback-modal-title" className="text-base sm:text-lg font-bold">
              Share Feedback
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close feedback modal"
            className="p-1 rounded-lg text-emerald-200 hover:text-white hover:bg-emerald-700/70 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Zero-PII Privacy Notice */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-start gap-2.5 text-xs text-emerald-900">
            <ShieldCheck className="h-4 w-4 text-emerald-700 flex-shrink-0 mt-0.5" />
            <p>
              <strong>Anonymous Feedback:</strong> Please do not enter personal information
              (name, phone number, email, or address). Only your selected category and plain text are stored.
            </p>
          </div>

          {submitted ? (
            <div className="py-6 text-center space-y-3">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle className="h-7 w-7" />
              </div>
              <h3 className="text-base font-bold text-gray-900">Thank you for your feedback!</h3>
              <p className="text-xs text-gray-600 max-w-sm mx-auto">
                Your anonymous suggestion has been recorded to help improve Karnataka APMC Mandi insights.
              </p>
              <div className="pt-2 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setSubmitted(false)}
                  className="px-4 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                >
                  Send Another
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-center gap-2 text-xs text-red-800">
                  <AlertCircle className="h-4 w-4 text-red-600 flex-shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="feedback-category"
                  className="block text-xs font-semibold text-gray-700 mb-1"
                >
                  Category
                </label>
                <select
                  id="feedback-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as FeedbackCategory)}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-lg text-sm font-medium text-gray-800 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                >
                  {FEEDBACK_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="feedback-message"
                    className="block text-xs font-semibold text-gray-700"
                  >
                    Your Feedback
                  </label>
                  <span className="text-[11px] text-gray-500">
                    {message.length}/{MAX_MESSAGE_LENGTH}
                  </span>
                </div>
                <textarea
                  id="feedback-message"
                  rows={4}
                  maxLength={MAX_MESSAGE_LENGTH}
                  value={message}
                  onChange={(e) => setMessage(e.target.value.slice(0, MAX_MESSAGE_LENGTH))}
                  placeholder="Share a feature idea, report a mobile UI issue, or request missing mandis/crops..."
                  className="w-full p-3 bg-gray-50 border border-gray-300 rounded-lg text-sm text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 resize-y"
                />

                {hasContactDetails && (
                  <div
                    role="status"
                    className="mt-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start gap-2 text-xs text-amber-800"
                  >
                    <AlertCircle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
                    <span>
                      Personal contact details (such as a 10-digit phone number or email address) will be automatically removed before submission.
                    </span>
                  </div>
                )}

                {speechSupported && (
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleToggleSpeech}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        isListening
                          ? 'bg-red-50 text-red-700 border-red-300 hover:bg-red-100'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                      }`}
                    >
                      {isListening ? (
                        <>
                          <MicOff className="h-3.5 w-3.5 animate-pulse" />
                          Stop Listening
                        </>
                      ) : (
                        <>
                          <Mic className="h-3.5 w-3.5" />
                          Speak Feedback
                        </>
                      )}
                    </button>
                    <span className="text-[11px] text-gray-400">
                      {isListening
                        ? 'Listening in browser (no audio uploaded)...'
                        : 'Transcribed locally in browser'}
                    </span>
                  </div>
                )}
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !message.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg shadow-sm transition-colors"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      Submit Feedback
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
