// How two browsers find each other and get a connection. The rest of the game knows only this, so a server of our own can replace the public one.
import type { DataConnection, Peer as PeerType, PeerOptions } from 'peerjs';

/** An open connection. Texts arrive complete and in order. */
export interface Link {
  onText: ((text: unknown) => void) | undefined;
  onClosed: (() => void) | undefined;
  send(text: string): void;
  close(): void;
}

export interface Exchange {
  /** Waits for others under this code. Fails with `CodeTaken` when somebody already does. */
  open(code: string, onLink: (link: Link) => void): Promise<void>;
  /** Connects to whoever waits under this code. */
  call(code: string): Promise<Link>;
  /** Ends everything, connections included. */
  close(): void;
}

export class CodeTaken extends Error {}
/** An error whose text is meant for the player. */
export class NoConnection extends Error {}

const PREFIX = 'sungrid-2035-';
const PATIENCE_MS = 20_000;

/** Browsers talk to each other directly. The public PeerJS server only introduces them, and relays when a network allows nothing else. */
export class PeerExchange implements Exchange {
  private readonly options: PeerOptions;
  private peer: PeerType | undefined;
  private closed = false;

  /** `localPort`: an exchange on this computer, for tests. */
  constructor(localPort?: number) {
    this.options = localPort ? { host: '127.0.0.1', port: localPort, path: '/', secure: false, debug: 0 } : { debug: 0 };
  }

  async open(code: string, onLink: (link: Link) => void): Promise<void> {
    const peer = await this.register(PREFIX + code);
    // `once`, because Chromium sometimes says twice that a connection is open. Two links would share it, and closing one would end both.
    peer.on('connection', (c) => c.once('open', () => onLink(linkOf(c))));
  }

  async call(code: string): Promise<Link> {
    if (!this.peer || this.peer.destroyed || this.peer.disconnected) {
      this.peer?.destroy();
      await this.register();
    }
    const peer = this.peer!;
    return new Promise((resolve, reject) => {
      const connection = peer.connect(PREFIX + code, { serialization: 'raw', reliable: true });
      const done = (error?: Error) => {
        clearTimeout(timer);
        peer.off('error', failed);
        if (!error) return resolve(linkOf(connection));
        connection.close();
        reject(error);
      };
      const failed = (e: { type: string }) => done(new NoConnection(e.type === 'peer-unavailable' ? 'There is no open game with this code. Ask for a new invite.' : 'The connection service does not answer. Try again in a moment.'));
      const timer = setTimeout(() => done(new NoConnection('Your two networks do not let a connection through. Another network, such as a phone hotspot, often helps.')), PATIENCE_MS);
      peer.on('error', failed);
      connection.once('open', () => done());
    });
  }

  close(): void {
    this.closed = true;
    this.peer?.destroy();
  }

  private async register(id?: string): Promise<PeerType> {
    const { Peer } = await import('peerjs');
    const peer = id ? new Peer(id, this.options) : new Peer(this.options);
    this.peer = peer;
    if (this.closed) peer.destroy();
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new NoConnection('The connection service does not answer. Try again in a moment.')), PATIENCE_MS);
      peer.once('open', () => {
        clearTimeout(timer);
        resolve();
      });
      peer.once('error', (e) => {
        clearTimeout(timer);
        reject(e.type === 'unavailable-id' ? new CodeTaken() : new NoConnection('The connection service cannot be reached. Check your internet connection and try again.'));
      });
    });
    // Connections that are already open live on without the service. It is needed again only to let somebody in.
    let wait = 1000;
    peer.on('error', () => undefined);
    peer.on('open', () => (wait = 1000));
    peer.on('disconnected', () => {
      if (this.closed || peer.destroyed) return;
      setTimeout(() => !peer.destroyed && peer.disconnected && peer.reconnect(), wait);
      wait = Math.min(15_000, wait * 2);
    });
    return peer;
  }
}

function linkOf(connection: DataConnection): Link {
  let open = true;
  const link: Link = {
    onText: undefined,
    onClosed: undefined,
    send: (text) => {
      if (open && connection.open) void connection.send(text);
    },
    close: () => {
      open = false;
      connection.close();
    },
  };
  connection.on('data', (data) => open && link.onText?.(data));
  connection.on('error', () => undefined);
  connection.on('close', () => {
    if (!open) return;
    open = false;
    link.onClosed?.();
  });
  return link;
}
