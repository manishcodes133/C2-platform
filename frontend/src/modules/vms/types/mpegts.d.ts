declare module 'mpegts.js' {
  export interface MediaDataSource {
    type: string;
    url?: string;
    isLive?: boolean;
    cors?: boolean;
    withCredentials?: boolean;
    hasAudio?: boolean;
    hasVideo?: boolean;
    duration?: number;
    filesize?: number;
  }

  export interface Config {
    enableWorker?: boolean;
    lazyLoad?: boolean;
    lazyLoadMaxDuration?: number;
    lazyLoadRecoverDuration?: number;
    seekType?: 'range' | 'param' | 'custom';
    seekParamStart?: string;
    seekParamEnd?: string;
    accurateSeek?: boolean;
    autoCleanupSourceBuffer?: boolean;
    autoCleanupMaxBackwardDuration?: number;
    autoCleanupMinBackwardDuration?: number;
    fixAudioTimestampGap?: boolean;
    statisticsInfoReportInterval?: number;
  }

  export interface Player {
    attachMediaElement(element: HTMLMediaElement): void;
    load(): void;
    play(): Promise<void>;
    pause(): void;
    unload(): void;
    detachMediaElement(): void;
    destroy(): void;
    on(event: string, callback: (...args: unknown[]) => void): void;
    off(event: string, callback: (...args: unknown[]) => void): void;
  }

  export interface Events {
    ERROR: string;
    LOADING_COMPLETE: string;
    RECOVERED_EARLY_EOF: string;
    MEDIA_INFO: string;
    METADATA_ARRIVED: string;
    SCRIPTDATA_ARRIVED: string;
    STATISTICS_INFO: string;
  }

  export interface ErrorTypes {
    NETWORK_ERROR: string;
    MEDIA_ERROR: string;
    OTHER_ERROR: string;
  }

  export interface ErrorDetails {
    NETWORK_EXCEPTION: string;
    NETWORK_STATUS_CODE_INVALID: string;
    NETWORK_TIMEOUT: string;
    NETWORK_UNRECOVERABLE_EARLY_EOF: string;
    MEDIA_MSE_ERROR: string;
    MEDIA_FORMAT_ERROR: string;
    MEDIA_FORMAT_UNSUPPORTED: string;
    MEDIA_CODEC_UNSUPPORTED: string;
  }

  interface Mpegts {
    isSupported(): boolean;
    createPlayer(dataSource: MediaDataSource, config?: Config): Player;
    Events: Events;
    ErrorTypes: ErrorTypes;
    ErrorDetails: ErrorDetails;
    version: string;
  }

  const mpegts: Mpegts;
  export default mpegts;
}
