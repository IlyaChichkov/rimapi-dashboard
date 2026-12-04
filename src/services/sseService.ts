type SseListener = (event: MessageEvent) => void;
type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';
type StatusListener = (status: ConnectionStatus) => void;
type EventCountListener = (count: number) => void;

class SseService {
    private static instance: SseService;
    private eventSource: EventSource | null = null;
    private listeners: Record<string, SseListener[]> = {};
    private eventSourceListeners: Record<string, (event: MessageEvent) => void> = {};
    private statusListeners: StatusListener[] = [];
    private eventCountListeners: EventCountListener[] = [];
    private connectionStatus: ConnectionStatus = 'disconnected';
    private eventCount = 0;
    private apiUrl = 'http://localhost:8765/api/v1';
    private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    private shouldReconnect = false;

    public static getInstance(): SseService {
        if (!SseService.instance) SseService.instance = new SseService();
        return SseService.instance;
    }

    public setApiUrl(url: string) { this.apiUrl = url.trim().replace(/\/+$/, ''); }
    public getApiUrl() { return this.apiUrl; }
    public getReadyState() { return this.eventSource?.readyState ?? -1; }
    public getStatus() { return this.connectionStatus; }
    public getEventCount() { return this.eventCount; }

    private cancelReconnect() {
        if (this.reconnectTimer !== null) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }

    public disconnect() {
        this.shouldReconnect = false;
        this.cancelReconnect();
        const source = this.eventSource;
        this.eventSource = null;
        this.eventSourceListeners = {};
        source?.close();
        this.setConnectionStatus('disconnected');
    }

    public connect() {
        if (!this.apiUrl) return;
        this.shouldReconnect = true;
        this.cancelReconnect();
        if (this.eventSource && this.eventSource.readyState !== EventSource.CLOSED) return;
        this.setConnectionStatus('connecting');
        let source: EventSource;
        try {
            source = new EventSource(`${this.apiUrl}/events`);
        } catch {
            this.setConnectionStatus('disconnected');
            this.scheduleReconnect();
            return;
        }
        this.eventSource = source;
        this.eventSourceListeners = {};
        source.onopen = () => {
            if (this.eventSource !== source) return;
            Object.keys(this.listeners).forEach(event => this.attachListenerToEventSource(event));
            this.setConnectionStatus('connected');
        };
        source.onmessage = event => {
            if (this.eventSource !== source) return;
            this.incrementEventCount();
            this.internalDispatch('message', event);
        };
        source.onerror = () => {
            if (this.eventSource !== source) return;
            this.eventSource = null;
            this.eventSourceListeners = {};
            source.close();
            this.setConnectionStatus('disconnected');
            this.scheduleReconnect();
        };
        Object.keys(this.listeners).forEach(event => this.attachListenerToEventSource(event));
    }

    private scheduleReconnect() {
        if (!this.shouldReconnect || this.reconnectTimer !== null) return;
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            if (this.shouldReconnect) this.connect();
        }, 5000);
    }

    private attachListenerToEventSource(event: string) {
        const source = this.eventSource;
        if (event === 'message' || !source || source.readyState === EventSource.CLOSED || this.eventSourceListeners[event]) return;
        const handler = (message: MessageEvent) => {
            if (this.eventSource !== source) return;
            this.incrementEventCount();
            this.internalDispatch(event, message);
        };
        this.eventSourceListeners[event] = handler;
        source.addEventListener(event, handler as EventListener);
    }

    private setConnectionStatus(status: ConnectionStatus) {
        if (this.connectionStatus === status) return;
        this.connectionStatus = status;
        this.statusListeners.forEach(listener => listener(status));
    }

    private incrementEventCount() {
        this.eventCount++;
        this.eventCountListeners.forEach(listener => {
            try { listener(this.eventCount); }
            catch (error) { console.error('[SSE] Error in event count listener:', error); }
        });
    }

    private internalDispatch(event: string, message: MessageEvent) {
        this.listeners[event]?.slice().forEach(listener => {
            try { listener(message); }
            catch (error) { console.error(`[SSE] Error in listener for "${event}":`, error); }
        });
    }

    public addEventListener(event: string, listener: SseListener) {
        if (!this.listeners[event]) this.listeners[event] = [];
        if (!this.listeners[event].includes(listener)) this.listeners[event].push(listener);
        // EventSource supports subscriptions before its connection opens.
        this.attachListenerToEventSource(event);
    }

    public removeEventListener(event: string, listener: SseListener) {
        this.listeners[event] = this.listeners[event]?.filter(candidate => candidate !== listener) || [];
        if (!this.listeners[event].length && this.eventSourceListeners[event]) {
            this.eventSource?.removeEventListener(event, this.eventSourceListeners[event] as EventListener);
            delete this.eventSourceListeners[event];
        }
    }

    public addStatusListener(listener: StatusListener) {
        this.statusListeners.push(listener);
        listener(this.connectionStatus);
    }
    public removeStatusListener(listener: StatusListener) {
        this.statusListeners = this.statusListeners.filter(candidate => candidate !== listener);
    }
    public addEventCountListener(listener: EventCountListener) {
        this.eventCountListeners.push(listener);
        listener(this.eventCount);
    }
    public removeEventCountListener(listener: EventCountListener) {
        this.eventCountListeners = this.eventCountListeners.filter(candidate => candidate !== listener);
    }
    public testIncrementCount() { this.incrementEventCount(); }
}

export const sseService = SseService.getInstance();
