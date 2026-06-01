#!/usr/bin/env python
"""
Test script to verify signal processing fixes.
"""
import sys
sys.path.insert(0, '.')

try:
    from app.services.signal_analyzer_service import (
        _detect_modulation,
        _extract_peak_frequency_hz,
        generate_spectrum,
    )
    from app.services.signal_control_service import _create_stream_samples
    
    print("✓ All imports successful")
    
    # Test sample generation
    samples = _create_stream_samples(sample_rate=1024.0, chunk_size=256)
    print(f"✓ Generated {len(samples)} signal samples")
    
    # Test spectrum generation
    spectrum = generate_spectrum(samples, sample_rate=1024.0)
    print(f"✓ Generated spectrum with {len(spectrum.frequencies)} frequency bins")
    print(f"  Peak power: {max(spectrum.powers) if spectrum.powers else 'N/A'} dBm")
    
    # Test frequency extraction
    freq = _extract_peak_frequency_hz(spectrum, sample_rate=1024.0)
    print(f"✓ Extracted peak frequency: {freq} Hz ({freq/1e6:.2f} MHz)")
    
    # Verify it's not 0
    assert freq > 0, f"Frequency should not be 0, got {freq}"
    print(f"  ✓ Frequency is non-zero: {freq}")
    
    # Test modulation detection
    modulation = _detect_modulation(spectrum, samples)
    print(f"✓ Detected modulation: {modulation}")
    
    # Verify it's not hardcoded "STREAM"
    assert modulation != "STREAM", f"Modulation should not be 'STREAM', got {modulation}"
    print(f"  ✓ Modulation is realistic: {modulation}")
    
    print("\n✅ All tests passed! Backend fixes are working correctly.")
    sys.exit(0)
    
except Exception as e:
    print(f"❌ Error: {e}")
    import traceback
    traceback.print_exc()
    sys.exit(1)
