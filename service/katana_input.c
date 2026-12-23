// macOS Core Audio input for the KATANA3. The only output is mono PCM to stdout.
// The HAL callback never waits for the browser, allocates memory or touches disk.
#include <CoreAudio/CoreAudio.h>
#include <CoreFoundation/CoreFoundation.h>
#include <signal.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdlib.h>
#include <unistd.h>

#define CAPACITY 16384u
static int16_t pcm[CAPACITY];
static atomic_uint produced, consumed;
static volatile sig_atomic_t stopping;
static unsigned channel;

static void stop(int reason) { stopping = 1; }

static OSStatus input(AudioDeviceID device, const AudioTimeStamp *now, const AudioBufferList *in,
                      const AudioTimeStamp *when, AudioBufferList *out,
                      const AudioTimeStamp *outputTime, void *context) {
    if (!in) return noErr;
    unsigned index = channel;
    for (unsigned i = 0; i < in->mNumberBuffers; i++) {
        const AudioBuffer b = in->mBuffers[i];
        if (index >= b.mNumberChannels) {
            index -= b.mNumberChannels;
            continue;
        }
        const float *samples = b.mData;
        unsigned frames = b.mDataByteSize / (sizeof(float) * b.mNumberChannels);
        unsigned start = atomic_load(&produced);
        if (!samples || frames > CAPACITY - (start - atomic_load(&consumed))) break;
        for (unsigned f = 0; f < frames; f++) {
            float x = samples[f * b.mNumberChannels + index];
            pcm[(start+f) % CAPACITY] = x >= 1 ? 32767 : x <= -1 ? -32768 : (int16_t)(x * 32768);
        }
        atomic_store(&produced, start + frames);
        break;
    }
    return noErr;
}

static AudioDeviceID findKatana(void) {
    AudioObjectPropertyAddress addr = {
        kAudioHardwarePropertyDevices, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain
    };
    AudioDeviceID devices[128];
    UInt32 size = sizeof(devices);
    if (AudioObjectGetPropertyData(kAudioObjectSystemObject,&addr,0,NULL,&size,devices)) return 0;
    addr.mSelector = kAudioObjectPropertyName;
    for (unsigned i = 0; i < size / sizeof(AudioDeviceID); i++) {
        CFStringRef name;
        UInt32 bytes = sizeof(name);
        if (AudioObjectGetPropertyData(devices[i],&addr,0,NULL,&bytes,&name)) continue;
        Boolean match = CFEqual(name,CFSTR("KATANA3"));
        CFRelease(name);
        if (match) return devices[i];
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc != 2 || argv[1][0] < '1' || argv[1][0] > '4' || argv[1][1]) return 2;
    channel = argv[1][0] - '1';
    AudioDeviceID device = findKatana();
    if (!device) return 3;
    AudioObjectPropertyAddress addr = {
        kAudioDevicePropertyStreamFormat, kAudioObjectPropertyScopeInput, kAudioObjectPropertyElementMain
    };
    AudioStreamBasicDescription fmt;
    UInt32 bytes = sizeof(fmt);
    if (AudioObjectGetPropertyData(device,&addr,0,NULL,&bytes,&fmt) ||
        fmt.mSampleRate != 44100 || fmt.mChannelsPerFrame != 4 ||
        !(fmt.mFormatFlags & kAudioFormatFlagIsFloat) || fmt.mBitsPerChannel != 32) return 4;

    AudioDeviceIOProcID proc;
    if (AudioDeviceCreateIOProcID(device,input,NULL,&proc)) return 5;
    // Disable output streams for this IOProc only. No global routing changes.
    addr.mSelector = kAudioDevicePropertyIOProcStreamUsage;
    addr.mScope = kAudioObjectPropertyScopeOutput;
    if (AudioObjectGetPropertyDataSize(device,&addr,0,NULL,&bytes)) return 6;
    AudioHardwareIOProcStreamUsage *usage = calloc(1,bytes);
    if (!usage) return 6;
    usage->mIOProc = (void *)proc;
    if (AudioObjectGetPropertyData(device,&addr,0,NULL,&bytes,usage)) return 6;
    for (unsigned i = 0; i < usage->mNumberStreams; i++) usage->mStreamIsOn[i] = 0;
    if (AudioObjectSetPropertyData(device,&addr,0,NULL,bytes,usage)) return 6;
    free(usage);
    signal(SIGTERM,stop);
    signal(SIGPIPE,SIG_IGN);
    if (AudioDeviceStart(device,proc)) return 7;
    while (!stopping) {
        unsigned start = atomic_load(&consumed);
        unsigned available = atomic_load(&produced) - start;
        if (!available) { usleep(3000); continue; }
        unsigned span = CAPACITY - start % CAPACITY;
        unsigned count = available < span ? available : span;
        if (write(STDOUT_FILENO,pcm + start % CAPACITY,count * 2) != count * 2) break;
        atomic_store(&consumed,start + count);
    }
    AudioDeviceStop(device,proc);
    AudioDeviceDestroyIOProcID(device,proc);
    return 0;
}
