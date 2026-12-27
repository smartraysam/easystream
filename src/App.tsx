import React, { useState, useEffect } from 'react';
import { useWorshipSync } from './hooks/useWorshipSync';
import { Header } from './components/Header';
import { SchedulePanel } from './components/SchedulePanel';
import { LiveConsole } from './components/LiveConsole';
import { StyleEditor } from './components/StyleEditor';
import { LibraryModal } from './components/LibraryModal';
import { ScriptureModal } from './components/ScriptureModal';
import { OnlineLyricsSearchModal } from './components/OnlineLyricsSearchModal';
import { DisplayView } from './components/DisplayView';
import { StageView } from './components/StageView';
import { TimerDisplayView } from './components/TimerDisplayView';
import { TimerModal } from './components/TimerModal';
import { SessionModal } from './components/SessionModal';
import { V2Presenter } from './components/V2Presenter';
import { FormatSettingsModal } from './components/FormatSettingsModal';
import { RemoteScheduleModal } from './components/RemoteScheduleModal';
import { LibraryItem, ScheduleItem, PresenterLayout } from './types';

export const App: React.FC = () => {
  const {
    sessionId,
    switchSession,
    saveCurrentSession,
    hasPromptedSession,
    setHasPromptedSession,
    state,
    isConnected,
    progress,
    jumpTo,
    togglePlay,
    restart,
    setWpm,
    setLines,
    updateTheme,
    updateLiveState,
    setQuickAlert,
    startTimer,
    pauseTimer,
    resetTimer,
    adjustTimer,
    setTimerConfig,
    setTimerPrompt,
    addTimerSlot,
    updateTimerSlot,
    deleteTimerSlot,
    reorderTimerSlots,
    jumpToTimerSlot,
    nextTimerSlot,
    prevTimerSlot,
    setTimerSlots,
    loadScheduleItem,
    updateSchedule,
    saveSchedule,
    loadSchedule,
    deleteSchedule,
    saveLibraryItem,
    deleteLibraryItem,
    resetToDefault,
    resetAllToDefault,
  } = useWorshipSync();

  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const [isScriptureOpen, setIsScriptureOpen] = useState(false);
  const [isOnlineSearchOpen, setIsOnlineSearchOpen] = useState(false);
  const [isTimerOpen, setIsTimerOpen] = useState(false);
  const [isSessionModalOpen, setIsSessionModalOpen] = useState(false);
  const [isFormatSettingsOpen, setIsFormatSettingsOpen] = useState(false);
  const [isRemoteScheduleOpen, setIsRemoteScheduleOpen] = useState(false);

  // Handle adding an item from library to the active schedule
  const handleAddToSchedule = (item: LibraryItem) => {
    const newScheduleItem: ScheduleItem = {
      id: `sched-item-${Date.now()}`,
      libraryItemId: item.id,
      title: item.title,
      category: item.category,
      lines: item.lines,
      themeOverride: item.themeOverride,
    };
    const current = Array.isArray(state.schedule) ? state.schedule : [];
    updateSchedule([...current, newScheduleItem]);
  };

  const handleRemoveFromSchedule = (id: string) => {
    const current = Array.isArray(state.schedule) ? state.schedule : [];
    updateSchedule(current.filter((item: ScheduleItem) => item.id !== id));
  };

  // Handle instantly presenting an item live
  const handleGoLiveWithLibraryItem = (item: LibraryItem) => {
    setLines(item.title, item.author || '', item.lines, item.category);
    if (item.themeOverride) {
      updateTheme(item.themeOverride);
    }
    if (state.liveState.isClearText) {
      updateLiveState({ isClearText: false });
    }
  };

  // Simple client-side route checking
  const pathname = window.location.pathname;
  const searchParams = new URLSearchParams(window.location.search);
  const isOverlayMode = searchParams.get('overlay') === '1' || searchParams.get('transparent') === '1';

  // Normalize legacy /v2 URL to /modern in browser history without reload
  useEffect(() => {
    if (window.location.pathname === '/v2' || window.location.pathname === '/v2.html') {
      window.history.replaceState(null, '', '/modern' + window.location.search);
    }
  }, []);

  if (pathname === '/display' || pathname === '/display.html') {
    return <DisplayView state={state} progress={progress} isOverlay={isOverlayMode} />;
  }

  if (pathname === '/stage' || pathname === '/stage.html') {
    return <StageView state={state} progress={progress} />;
  }

  if (pathname === '/timer' || pathname === '/timer.html' || pathname === '/countdown' || pathname === '/countdown.html') {
    return (
      <TimerDisplayView
        timerState={state.timerState}
        liveState={state.liveState}
        isOverlay={isOverlayMode}
        onSetTimerConfig={setTimerConfig}
        onJumpToTimerSlot={jumpToTimerSlot}
      />
    );
  }

  // Explicit classic mode check
  const isExplicitClassic =
    pathname === '/classic' ||
    pathname === '/classic.html' ||
    searchParams.get('mode') === 'classic' ||
    searchParams.get('classic') === '1';

  // Explicit modern mode check (supports /modern and legacy /v2)
  const isExplicitModern =
    pathname === '/modern' ||
    pathname === '/modern.html' ||
    pathname === '/v2' ||
    pathname === '/v2.html' ||
    searchParams.get('mode') === 'modern' ||
    searchParams.get('modern') === '1' ||
    searchParams.get('mode') === 'v2' ||
    searchParams.get('v2') === '1';

  // Layout preference (modern/easyworship is the DEFAULT layout)
  const storedLayout = (typeof window !== 'undefined'
    ? localStorage.getItem('easypresenter_workspace_layout')
    : null) as PresenterLayout | null;
  const currentLayout: PresenterLayout =
    state.theme?.presenterLayout || storedLayout || 'easyworship';

  // Modern presenter view is the DEFAULT layout for the application:
  // Renders by default at '/', at '/modern', or whenever classic is not explicitly chosen.
  const shouldRenderModern =
    isExplicitModern || (!isExplicitClassic && currentLayout !== 'classic');

  if (shouldRenderModern) {
    return (
      <V2Presenter
        state={state}
        sessionId={sessionId}
        isConnected={isConnected}
        onSetLines={setLines}
        onJumpTo={jumpTo}
        onUpdateLiveState={updateLiveState}
        onStartTimer={startTimer}
        onPauseTimer={pauseTimer}
        onResetTimer={resetTimer}
        adjustTimer={adjustTimer}
        setTimerConfig={setTimerConfig}
        setTimerPrompt={setTimerPrompt}
        onUpdateTheme={updateTheme}
        onSaveLibraryItem={saveLibraryItem}
        onDeleteLibraryItem={deleteLibraryItem}
        onAddToSchedule={handleAddToSchedule}
        onLoadScheduleItem={loadScheduleItem}
        onUpdateSchedule={updateSchedule}
        onRemoveFromSchedule={handleRemoveFromSchedule}
      />
    );
  }

  return (
    <div className="studio-container">
      {/* Top Header Navigation & Emergency Live Bar */}
      <Header
        isConnected={isConnected}
        sessionId={sessionId}
        onOpenSessionModal={() => setIsSessionModalOpen(true)}
        liveState={state.liveState}
        timerState={state.timerState}
        onUpdateLiveState={updateLiveState}
        onSetQuickAlert={setQuickAlert}
        onOpenLibrary={() => setIsLibraryOpen(true)}
        onOpenScriptures={() => setIsScriptureOpen(true)}
        onOpenOnlineSearch={() => setIsOnlineSearchOpen(true)}
        onOpenTimer={() => setIsTimerOpen(true)}
        onOpenFormatSettings={() => setIsFormatSettingsOpen(true)}
        onSetTimerConfig={setTimerConfig}
        onResetToDefault={resetToDefault}
        onResetAllToDefault={resetAllToDefault}
      />

      {/* Main Studio 3-Column Work Area */}
      <div className="studio-grid">
        {/* Left Column: Service Schedule & Sets */}
        <SchedulePanel
          schedule={state.schedule}
          savedSchedules={state.savedSchedules}
          currentScheduleId={state.currentScheduleId}
          activeScheduleIndex={state.activeScheduleIndex}
          onLoadScheduleItem={loadScheduleItem}
          onUpdateSchedule={updateSchedule}
          onSaveSchedule={saveSchedule}
          onLoadSchedule={loadSchedule}
          onDeleteSchedule={deleteSchedule}
          onOpenLibrary={() => setIsLibraryOpen(true)}
          onOpenRemoteSync={() => setIsRemoteScheduleOpen(true)}
        />

        {/* Center Column: Live Monitor, Slide Grid & Playback Transport */}
        <LiveConsole
          state={state}
          progress={progress}
          onJumpTo={jumpTo}
          onTogglePlay={togglePlay}
          onRestart={restart}
          onSetWpm={setWpm}
          onSetLines={setLines}
          onOpenScriptures={() => setIsScriptureOpen(true)}
        />

        {/* Right Column: EasyWorship Style & Theme Inspector */}
        <StyleEditor
          theme={state.theme}
          onUpdateTheme={updateTheme}
        />
      </div>

      {/* Dedicated Scripture Search & Projection Modal */}
      <ScriptureModal
        isOpen={isScriptureOpen}
        onClose={() => setIsScriptureOpen(false)}
        library={state.library}
        onSaveLibraryItem={saveLibraryItem}
        onAddToSchedule={handleAddToSchedule}
        onGoLiveWithItem={handleGoLiveWithLibraryItem}
        isScriptureLive={state.category === 'scripture'}
      />

      {/* Song & Scripture Library Drawer / Modal */}
      <LibraryModal
        isOpen={isLibraryOpen}
        onClose={() => setIsLibraryOpen(false)}
        library={state.library}
        onSaveLibraryItem={saveLibraryItem}
        onDeleteLibraryItem={deleteLibraryItem}
        onAddToSchedule={handleAddToSchedule}
        onGoLiveWithItem={handleGoLiveWithLibraryItem}
        onOpenOnlineSearch={() => {
          setIsLibraryOpen(false);
          setIsOnlineSearchOpen(true);
        }}
        onOpenScriptures={() => {
          setIsLibraryOpen(false);
          setIsScriptureOpen(true);
        }}
      />

      {/* Online Lyrics Search & Instant Auto-Save Modal */}
      <OnlineLyricsSearchModal
        isOpen={isOnlineSearchOpen}
        onClose={() => setIsOnlineSearchOpen(false)}
        library={state.library}
        onSaveLibraryItem={saveLibraryItem}
        onAddToSchedule={handleAddToSchedule}
        onGoLiveWithItem={handleGoLiveWithLibraryItem}
      />

      {/* Countdown & Overtime Timer Management Modal */}
      <TimerModal
        isOpen={isTimerOpen}
        onClose={() => setIsTimerOpen(false)}
        timerState={state.timerState}
        onStartTimer={startTimer}
        onPauseTimer={pauseTimer}
        onResetTimer={resetTimer}
        onAdjustTimer={adjustTimer}
        onSetTimerConfig={setTimerConfig}
        onSetTimerPrompt={setTimerPrompt}
        onAddTimerSlot={addTimerSlot}
        onUpdateTimerSlot={updateTimerSlot}
        onDeleteTimerSlot={deleteTimerSlot}
        onReorderTimerSlots={reorderTimerSlots}
        onJumpToTimerSlot={jumpToTimerSlot}
        onNextTimerSlot={nextTimerSlot}
        onPrevTimerSlot={prevTimerSlot}
        onSetTimerSlots={setTimerSlots}
      />

      {/* Session Management & Startup Room Selector Modal */}
      <SessionModal
        isOpen={isSessionModalOpen || !hasPromptedSession}
        onClose={() => {
          setIsSessionModalOpen(false);
          setHasPromptedSession(true);
        }}
        currentSessionId={sessionId}
        onSwitchSession={switchSession}
        onSaveSession={saveCurrentSession}
        onResetAllSessions={resetAllToDefault}
        isStartupPrompt={!hasPromptedSession}
      />

      {/* General Scripture & Lyrics Formatting Settings Modal */}
      <FormatSettingsModal
        isOpen={isFormatSettingsOpen}
        onClose={() => setIsFormatSettingsOpen(false)}
        theme={state.theme}
        timerState={state.timerState}
        onUpdateTheme={updateTheme}
        onSetTimerConfig={setTimerConfig}
        initialTab={state.category === 'song' || state.category === 'hymn' ? 'lyrics' : 'scripture'}
        activeCategory={state.category}
        sampleTitle={state.title}
        sampleVerse={state.lines[state.cur] || ''}
      />

      {/* Remote Schedule Sync Modal */}
      <RemoteScheduleModal
        isOpen={isRemoteScheduleOpen}
        onClose={() => setIsRemoteScheduleOpen(false)}
        sessionId={sessionId}
      />
    </div>
  );
};
export default App;
