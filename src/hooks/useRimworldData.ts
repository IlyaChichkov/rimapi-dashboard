import { useState, useCallback, useEffect, useRef } from 'react';
import { fetchRimWorldData, setApiBaseUrl } from '../services/rimworldApi';
import { RimWorldData, Colonist } from '../types';

export const useRimWorldData = (
    apiUrl: string,
    onGameStateChange: () => void,
    isAutoRefreshEnabled: boolean,
    refreshSignal: number
) => {
    const [data, setData] = useState<RimWorldData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
    const hasLoadedDataOnce = useRef(false);
    const inFlight = useRef(false);
    const generation = useRef(0);
    const invalidateRequests = useCallback(() => {
        ++generation.current;
        inFlight.current = false;
    }, []);

    const loadData = useCallback(async () => {
        if (inFlight.current) return;
        inFlight.current = true;
        const currentGeneration = generation.current;
        try {
            if (!hasLoadedDataOnce.current) setLoading(true);
            const rimWorldData = await fetchRimWorldData();
            if (currentGeneration !== generation.current) return;
            if (rimWorldData.gameState?.program_state !== 'Playing' || !rimWorldData.gameState.map_count) {
                onGameStateChange();
                return;
            }
            // A valid colony may contain no colonists.
            hasLoadedDataOnce.current = true;
            setData(rimWorldData);
            setLastUpdated(new Date());
            setError(null);
        } catch (error) {
            if (currentGeneration !== generation.current) return;
            setError(error instanceof Error ? error.message : 'Failed to load data from RimWorld API');
            onGameStateChange();
        } finally {
            if (currentGeneration === generation.current) {
                inFlight.current = false;
                setLoading(false);
            }
        }
    }, [onGameStateChange]);

    useEffect(() => {
        setApiBaseUrl(apiUrl);
        hasLoadedDataOnce.current = false;
        inFlight.current = false;
        setData(null);
        setError(null);
        void loadData();
        return invalidateRequests;
    }, [apiUrl, loadData, invalidateRequests]);

    useEffect(() => {
        if (!isAutoRefreshEnabled) return;
        const interval = setInterval(() => { void loadData(); }, 5000);
        return () => clearInterval(interval);
    }, [isAutoRefreshEnabled, loadData]);

    useEffect(() => {
        if (refreshSignal > 0) void loadData();
    }, [refreshSignal, loadData]);

    const getSortedColonists = useCallback((colonists: Colonist[], sortBy: 'name' | 'mood') => {
        const sorted = [...colonists];
        return sortBy === 'mood'
            ? sorted.sort((a, b) => (b.mood || 0) - (a.mood || 0))
            : sorted.sort((a, b) => a.name.localeCompare(b.name));
    }, []);

    return { data, loading, error, lastUpdated, refresh: loadData, getSortedColonists };
};
