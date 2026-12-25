import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  heroSettingsService,
  DEFAULT_HERO_SETTINGS,
  type FestivalTheme,
  type HeroSettings,
} from '../../Backend/src/services/heroSettingsService';
import { FestivalOverlay } from '../components/FestivalDecorations';

interface FestivalThemeContextValue {
  heroSettings: HeroSettings;
  festivalTheme: FestivalTheme;
  animationsEnabled: boolean;
  refreshTheme: () => Promise<void>;
}

const FestivalThemeContext = createContext<FestivalThemeContextValue>({
  heroSettings: DEFAULT_HERO_SETTINGS,
  festivalTheme: DEFAULT_HERO_SETTINGS.festival_theme || 'none',
  animationsEnabled: DEFAULT_HERO_SETTINGS.festival_animations ?? true,
  refreshTheme: async () => {},
});

export const useFestivalTheme = () => useContext(FestivalThemeContext);

export const FestivalThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [heroSettings, setHeroSettings] = useState<HeroSettings>(DEFAULT_HERO_SETTINGS);

  const refreshTheme = useCallback(async () => {
    const data = await heroSettingsService.getHeroSettings();
    if (data) setHeroSettings(data);
  }, []);

  useEffect(() => {
    refreshTheme();
  }, [refreshTheme]);

  const festivalTheme: FestivalTheme = heroSettings.festival_theme || 'none';
  const animationsEnabled = heroSettings.festival_animations ?? true;

  return (
    <FestivalThemeContext.Provider
      value={{ heroSettings, festivalTheme, animationsEnabled, refreshTheme }}
    >
      <FestivalOverlay theme={festivalTheme} enabled={animationsEnabled} />
      {children}
    </FestivalThemeContext.Provider>
  );
};
