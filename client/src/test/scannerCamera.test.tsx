import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import BarcodeScanner from '../components/common/BarcodeScanner';
import { useAuthStore } from '../store/useAuthStore';

const zx = vi.hoisted(() => ({ decode: vi.fn(), reset: vi.fn() }));
vi.mock('@zxing/library', () => ({
    BrowserMultiFormatReader: class {
        decodeFromStream = zx.decode;
        reset = zx.reset;
    },
}));

const initialMedia = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
const useMedia = (getUserMedia: ReturnType<typeof vi.fn>) => {
    Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true, value: { getUserMedia, enumerateDevices: vi.fn(async () => [
            { deviceId: 'front', kind: 'videoinput' },
            { deviceId: 'back', kind: 'videoinput' },
        ]) },
    });
};
const makeStream = (deviceId = 'back') => {
    const stop = vi.fn();
    const track = { stop, getSettings: () => ({ deviceId }) };
    return { stream: { getTracks: () => [track], getVideoTracks: () => [track] }, stop };
};
const pendingCamera = () => {
    let resolve!: (stream: unknown) => void;
    const response = new Promise(done => { resolve = done; });
    useMedia(vi.fn(() => response));
    return resolve;
};

beforeEach(() => {
    useAuthStore.setState({ language: 'fr' });
    zx.decode.mockReset().mockResolvedValue(undefined);
    zx.reset.mockReset();
});
afterEach(() => {
    cleanup();
    vi.useRealTimers();
    if (initialMedia) Object.defineProperty(navigator, 'mediaDevices', initialMedia);
    else Reflect.deleteProperty(navigator, 'mediaDevices');
});

test.each(['close', 'manual', 'unmount'])('discards late camera permission after %s and stops the unused stream', async action => {
    const allow = pendingCamera();
    const onDetected = vi.fn(), onClose = vi.fn();
    const view = render(<BarcodeScanner onDetected={onDetected} onClose={onClose}/>);
    if (action === 'close') fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    if (action === 'manual') fireEvent.click(screen.getByRole('button', { name: 'Saisie' }));
    if (action === 'unmount') view.unmount();
    const { stream, stop } = makeStream();
    await act(async () => { allow(stream); });
    expect(stop).toHaveBeenCalledOnce();
    expect(zx.decode).not.toHaveBeenCalled();
    expect(onDetected).not.toHaveBeenCalled();
});

test('prefers rear camera, switches once, and ignores a result from the old camera', async () => {
    const rear = makeStream(), front = makeStream('front');
    const getMedia = vi.fn().mockResolvedValueOnce(rear.stream).mockResolvedValueOnce(front.stream);
    useMedia(getMedia);
    const onDetected = vi.fn();
    render(<BarcodeScanner onDetected={onDetected} onClose={() => {}}/>);
    await waitFor(() => expect(zx.decode).toHaveBeenCalledOnce());
    expect(getMedia).toHaveBeenNthCalledWith(1, { audio: false, video: { facingMode: { ideal: 'environment' } } });
    fireEvent.click(await screen.findByRole('button', { name: /changer de caméra/i }));
    await waitFor(() => expect(zx.decode).toHaveBeenCalledTimes(2));
    expect(getMedia).toHaveBeenNthCalledWith(2, { audio: false, video: { deviceId: { exact: 'front' } } });
    expect(rear.stop).toHaveBeenCalled();
    vi.useFakeTimers();
    act(() => { zx.decode.mock.calls[0][2]({ getText: () => '00123' }); vi.advanceTimersByTime(900); });
    expect(onDetected).not.toHaveBeenCalled();
    act(() => {
        const decode = zx.decode.mock.calls[1][2];
        decode({ getText: () => '00042' }); decode({ getText: () => '00042' });
        vi.advanceTimersByTime(900);
    });
    expect(onDetected).toHaveBeenCalledExactlyOnceWith('00042');
    expect(front.stop).toHaveBeenCalled();
});

test('cancels a detected code during the close animation before delivering it', async () => {
    const { stream, stop } = makeStream();
    useMedia(vi.fn().mockResolvedValue(stream));
    const onDetected = vi.fn();
    render(<BarcodeScanner onDetected={onDetected} onClose={() => {}}/>);
    await waitFor(() => expect(zx.decode).toHaveBeenCalledOnce());
    vi.useFakeTimers();
    act(() => { zx.decode.mock.calls[0][2]({ getText: () => '00123' }); });
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    act(() => { vi.advanceTimersByTime(900); });
    expect(onDetected).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalled();
});
