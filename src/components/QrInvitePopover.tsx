'use client';

import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, QrCode, Share2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

interface QrInvitePopoverProps {
  roomCode: string;
}

export function QrInvitePopover({ roomCode }: QrInvitePopoverProps) {
  const [open, setOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  const inviteUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/room/${roomCode}` : `/room/${roomCode}`;

  useEffect(() => {
    setCanNativeShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  }, []);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    QRCode.toDataURL(inviteUrl, {
      width: 220,
      margin: 2,
      color: {
        dark: '#1A080C',
        light: '#FDF4E3',
      },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [open, inviteUrl]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, [open]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const handleShare = async () => {
    try {
      await navigator.share({
        title: `Join STARDUST Poker Table ${roomCode}`,
        text: `Join my poker table (Room ${roomCode})`,
        url: inviteUrl,
      });
    } catch {
      // User cancelled share
    }
  };

  return (
    <div className="relative" ref={popoverRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex h-9 items-center gap-1.5 rounded-full border border-[#E0AD52]/25 bg-[#241015] px-3 text-xs font-bold text-[#FDF4E3] transition hover:border-[#FF9F1C]/60 active:scale-95"
        aria-label="Invite friends via QR code"
      >
        <QrCode className="h-3.5 w-3.5 text-[#FF9F1C]" />
        <span>Invite</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            className="fixed left-4 right-4 top-14 z-50 mx-auto max-w-xs rounded-3xl border border-[#E0AD52]/35 bg-gradient-to-b from-[#230E13]/98 to-[#15080B]/98 p-4 shadow-2xl backdrop-blur-xl sm:absolute sm:left-auto sm:right-0 sm:top-11 sm:w-64"
          >
            <div className="mb-3 flex items-center justify-between border-b border-[#E0AD52]/20 pb-2.5">
              <div>
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#FF9F1C]">
                  Scan to Join
                </p>
                <p className="font-casino-display text-sm font-black tracking-wider text-[#FDF4E3]">
                  ROOM {roomCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E0AD52]/25 bg-[#12070A] text-[#FFE2A8]/75 transition hover:text-[#FDF4E3]"
                aria-label="Close invite popover"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex justify-center rounded-2xl border border-[#E0AD52]/35 bg-[#FDF4E3] p-2.5 shadow-inner">
              {qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qrDataUrl} alt={`QR code for room ${roomCode}`} className="h-44 w-44" />
              ) : (
                <div className="flex h-44 w-44 items-center justify-center text-xs text-[#4B0E1B]/70">
                  Generating…
                </div>
              )}
            </div>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#E0AD52]/30 bg-[#241015] text-xs font-bold text-[#FDF4E3] transition hover:border-[#FF9F1C]/60 active:scale-[0.98]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#2EC4B6]" />
                    <span className="text-[#B8F7F0]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#FF9F1C]" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>

              {canNativeShare && (
                <button
                  type="button"
                  onClick={handleShare}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#FFE2A8]/40 border-b-4 border-b-[#9E5206] bg-gradient-to-b from-[#FFB338] to-[#E6860B] px-3.5 text-xs font-black text-[#1A0904] transition active:translate-y-[2px] active:border-b-2"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Share</span>
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
