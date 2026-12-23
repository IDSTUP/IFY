export interface Display { id: number; label: string; width: number; height: number; primary: boolean }
declare global {
  interface Window {
    ify: {
      displays(): Promise<Display[]>;
      onDisplays(cb: () => void): void;
      pickMedia(): Promise<string[]>;
      allowMedia(paths: string[]): Promise<void>;
      pathOf(file: File): string;
      open(): Promise<{ text: string; file: string } | null>;
      save(text: string, as: boolean): Promise<string | null>;
      autosave(text: string): Promise<void>;
      restore(): Promise<{ text: string; file: string | null } | null>;
      newFile(): Promise<boolean>;
      onMenu(cb: (command: string) => void): void;
    };
  }
}
