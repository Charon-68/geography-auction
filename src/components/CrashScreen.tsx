import { Component, type ReactNode } from 'react';
import { reportCrash } from '../utils/notes';
import { AtlasButton } from './AtlasControls';

/** Shown instead of a blank page if something breaks. Matches and seats are stored, so a reload brings them back. */
export class CrashScreen extends Component<{ children: ReactNode }, { crashed: boolean }> {
  override state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  override componentDidCatch(error: unknown) {
    reportCrash(error);
  }

  override render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#F2E9D5] p-6 text-center dark:bg-[#0E141B]">
        <h1 className="font-display-soft text-4xl font-bold text-[#1F2922] dark:text-[#EAE3D2]">The map tore.</h1>
        <p className="mt-3 max-w-md text-[#434B3E] dark:text-[#B8B09E]">
          Something went wrong on this screen. Your match is saved: reload to pick it up again.
        </p>
        <AtlasButton variant="forest" size="lg" className="mt-6" onClick={() => window.location.reload()}>
          Reload
        </AtlasButton>
      </main>
    );
  }
}
