import { useState, useRef, useEffect } from 'react'

interface SegmentResult {
  segment: number
  success: boolean
  error?: string
  label?: string
}

interface ParsedSegment {
  segment: number
  start: string
  end: string
}

function App() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [segmentsText, setSegmentsText] = useState<string>('')
  const [videoId, setVideoId] = useState<string | null>(null)
  const [results, setResults] = useState<SegmentResult[]>([])
  const [isProcessing, setIsProcessing] = useState<boolean>(false)
  const [isUploading, setIsUploading] = useState<boolean>(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploadSuccess, setUploadSuccess] = useState<boolean>(false)
  const [parsedSegments, setParsedSegments] = useState<ParsedSegment[]>([])
  const [showParsedTable, setShowParsedTable] = useState<boolean>(false)
  const parsedTableRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (showParsedTable && parsedTableRef.current) {
      parsedTableRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [showParsedTable])

  const parseSegments = (text: string): ParsedSegment[] => {
    const segments: ParsedSegment[] = []
    const lines = text.split('\n')
    let i = 0

    while (i < lines.length) {
      const line = lines[i].trim()
      
      // Skip empty lines and ignored headers
      if (line.length === 0 || 
          line.startsWith('label each segment') || 
          line.startsWith('Segments (') || 
          line.startsWith('Click a segment')) {
        i++
        continue
      }

      // Check if this is a segment number
      if (/^\d+$/.test(line)) {
        const segNum = parseInt(line)
        i++
        
        // Find start time: next non-empty line that's not a separator or label
        let startTime = ''
        while (i < lines.length) {
          const nextLine = lines[i].trim()
          if (nextLine.length === 0 || 
              nextLine.startsWith('(') || 
              nextLine.toLowerCase().includes('label')) {
            i++
            continue
          }
          // Check if this is a separator line (—, -, →, etc.)
          if (nextLine.includes('—') || nextLine.includes('-') || nextLine.includes('→') || nextLine.includes('->')) {
            // Then the start time was the previous line we might have skipped? Wait, let's backtrack:
            // After segNum, first valid line is start time
            i++
            break
          }
          // This is the start time
          startTime = nextLine
          i++
          break
        }

        // Find separator line
        let foundSeparator = false
        while (i < lines.length) {
          const nextLine = lines[i].trim()
          if (nextLine.length === 0 || 
              nextLine.startsWith('(') || 
              nextLine.toLowerCase().includes('label')) {
            i++
            continue
          }
          if (nextLine.includes('—') || nextLine.includes('-') || nextLine.includes('→') || nextLine.includes('->')) {
            foundSeparator = true
            i++
            break
          }
          i++
        }

        // Find end time
        let endTime = ''
        while (i < lines.length) {
          const nextLine = lines[i].trim()
          if (nextLine.length === 0 || 
              nextLine.startsWith('(') || 
              nextLine.toLowerCase().includes('label')) {
            i++
            continue
          }
          // This is the end time
          endTime = nextLine
          i++
          break
        }

        // Skip the rest of this segment's lines (labels, durations)
        while (i < lines.length) {
          const nextLine = lines[i].trim()
          if (/^\d+$/.test(nextLine)) { // Next segment number
            break
          }
          i++
        }

        if (startTime && endTime) {
          segments.push({ segment: segNum, start: startTime, end: endTime })
        } else if (startTime) {
          // If we only found start time, add it anyway
          segments.push({ segment: segNum, start: startTime, end: '' })
        }
      } else {
        i++
      }
    }

    return segments
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setSelectedFile(e.target.files[0])
            setUploadError(null)
            setUploadSuccess(false)
            setVideoId(null)
            setResults([])
        }
    }

  const handleSegmentsTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setSegmentsText(e.target.value)
    setShowParsedTable(false)
  }

  const handleVerify = () => {
    // Read directly from textarea to get the latest value
    const textarea = document.querySelector('textarea')
    const text = textarea ? textarea.value : segmentsText
    const parsed = parseSegments(text)
    setParsedSegments(parsed)
    setShowParsedTable(true)
  }

  const handleUpload = async () => {
    if (!selectedFile) return
    setIsUploading(true)
    setUploadError(null)
    setUploadSuccess(false)

    const formData = new FormData()
    formData.append('file', selectedFile)

    try {
      const response = await fetch('http://localhost:8000/upload', {
        method: 'POST',
        body: formData
      })

      if (!response.ok) {
        throw new Error(`Upload failed: ${response.statusText}`)
      }

      const data = await response.json()
      setVideoId(data.video_id)
      setUploadSuccess(true)
    } catch (error) {
      console.error('Error uploading file:', error)
      setUploadError(error instanceof Error ? error.message : 'Unknown error')
    } finally {
      setIsUploading(false)
    }
  }

  const handleProcess = async () => {
    if (!videoId) return
    setIsProcessing(true)
    setResults([])

    try {
      const response = await fetch('http://localhost:8000/process', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ video_id: videoId, segments: segmentsText })
      })
      const data = await response.json()
      setResults(data.results)
    } catch (error) {
      console.error('Error processing video:', error)
    } finally {
      setIsProcessing(false)
    }
  }

  const handleDownloadSegment = (segmentNum: number) => {
    window.open(`http://localhost:8000/download/${segmentNum}`, '_blank')
  }

  const handleDownloadAll = () => {
    window.open('http://localhost:8000/download/all', '_blank')
  }

  return (
    <div style={{ 
      padding: '40px 40px', 
      maxWidth: '100%', 
      width: '100%',
      height: '100%',
      fontFamily: 'Georgia, serif',
      background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
      minHeight: '100vh',
      color: '#e2e8f0'
    }}>
      <h1 style={{ 
        fontSize: '2.5rem', 
        fontWeight: 700, 
        color: '#f1f5f9', 
        marginBottom: '40px',
        textAlign: 'center',
        letterSpacing: '0.5px',
        textShadow: '0 2px 8px rgba(0,0,0,0.3)'
      }}>
        Timed Segment Frame Extractor
      </h1>
      
      <div style={{ 
        marginBottom: '32px', 
        backgroundColor: 'rgba(15, 23, 42, 0.9)', 
        padding: '30px', 
        borderRadius: '16px',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.4)',
        border: '1px solid rgba(59, 130, 246, 0.2)'
      }}>
        <h3 style={{ 
          fontSize: '1.4rem', 
          color: '#f8fafc', 
          marginBottom: '20px',
          fontWeight: 600,
          borderBottom: '1px solid rgba(59, 130, 246, 0.3)',
          paddingBottom: '10px'
        }}>Select Video</h3>
        <input 
          type="file" 
          accept=".mp4"
          onChange={handleFileChange}
          style={{
            color: '#e2e8f0',
            marginBottom: '16px'
          }}
        />
        {selectedFile && (
          <div style={{ marginTop: '16px' }}>
            <p style={{ color: '#cbd5e1', marginBottom: '12px' }}>
              Selected: {selectedFile.name}
            </p>
            <button 
              onClick={handleUpload}
              disabled={isUploading}
              style={{
                backgroundColor: isUploading ? '#334155' : '#2563eb',
                color: 'white',
                border: 'none',
                padding: '12px 30px',
                borderRadius: '10px',
                fontSize: '1.05rem',
                fontWeight: 600,
                cursor: isUploading ? 'not-allowed' : 'pointer',
                boxShadow: '0 4px 12px rgba(37, 99, 235, 0.4)',
                transition: 'all 0.3s ease'
              }}
            >
              {isUploading ? 'Uploading...' : 'Upload Video'}
            </button>
            {uploadError && (
              <p style={{ 
                color: '#fca5a5', 
                marginTop: '14px',
                fontSize: '1rem',
                fontWeight: 500
              }}>
                Error: {uploadError}
              </p>
            )}
            {uploadSuccess && (
              <p style={{ 
                color: '#86efac', 
                marginTop: '14px',
                fontSize: '1rem',
                fontWeight: 500
              }}>
                Video uploaded successfully!
              </p>
            )}
          </div>
        )}
      </div>

      <div style={{ 
        marginBottom: '32px', 
        backgroundColor: 'rgba(15, 23, 42, 0.9)', 
        padding: '30px', 
        borderRadius: '16px',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.4)',
        border: '1px solid rgba(59, 130, 246, 0.2)'
      }}>
        <h3 style={{ 
          fontSize: '1.4rem', 
          color: '#f8fafc', 
          marginBottom: '20px',
          fontWeight: 600,
          borderBottom: '1px solid rgba(59, 130, 246, 0.3)',
          paddingBottom: '10px'
        }}>Paste Segment Timings</h3>
        <textarea
          style={{ 
            width: '100%', 
            minHeight: '240px',
            padding: '16px',
            border: '1px solid rgba(59, 130, 246, 0.3)',
            borderRadius: '10px',
            fontSize: '1rem',
            fontFamily: 'Georgia, serif',
            resize: 'vertical',
            backgroundColor: 'rgba(30, 41, 59, 0.8)',
            color: '#e2e8f0',
            outline: 'none',
            marginBottom: '16px'
          }}
          value={segmentsText}
          onChange={handleSegmentsTextChange}
          placeholder={`1
0:02.5 → 0:08.7
type label here...

2
0:08.7 → 0:12.3
No label yet`}
        />
        <div style={{ textAlign: 'center' }}>
          <button 
            onClick={handleVerify}
            style={{
              backgroundColor: '#f97316',
              color: 'white',
              border: 'none',
              padding: '10px 28px',
              borderRadius: '10px',
              fontSize: '1rem',
              fontWeight: 600,
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(249, 115, 22, 0.4)',
              transition: 'all 0.3s ease'
            }}
          >
            Verify Segments
          </button>
        </div>
        {showParsedTable && parsedSegments.length > 0 && (
          <div ref={parsedTableRef} style={{ marginTop: '24px' }}>
            <h4 style={{ marginBottom: '12px', color: '#f1f5f9' }}>Parsed Segments</h4>
            <table style={{ 
              width: '100%', 
              borderCollapse: 'collapse', 
              backgroundColor: 'rgba(30, 41, 59, 0.8)',
              borderRadius: '10px',
              overflow: 'hidden'
            }}>
              <thead>
                <tr style={{ backgroundColor: 'rgba(59, 130, 246, 0.3)' }}>
                  <th style={{ padding: '12px 16px', textAlign: 'left', color: '#f1f5f9', borderBottom: '1px solid rgba(59, 130, 246, 0.2)' }}>Segment No.</th>
                  <th style={{ padding: '12px 16px', textAlign: 'left', color: '#f1f5f9', borderBottom: '1px solid rgba(59, 130, 246, 0.2)' }}>Timing</th>
                </tr>
              </thead>
              <tbody>
                {parsedSegments.map((seg, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid rgba(59, 130, 246, 0.1)' }}>
                    <td style={{ padding: '12px 16px', color: '#e2e8f0' }}>{seg.segment}</td>
                    <td style={{ padding: '12px 16px', color: '#e2e8f0' }}>{seg.start} → {seg.end}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={{ marginBottom: '40px', textAlign: 'center' }}>
        <button 
          onClick={handleProcess} 
          disabled={!videoId || isProcessing}
          style={{
            backgroundColor: isProcessing ? '#334155' : '#059669',
            color: 'white',
            border: 'none',
            padding: '14px 40px',
            borderRadius: '12px',
            fontSize: '1.2rem',
            fontWeight: 700,
            cursor: isProcessing ? 'not-allowed' : 'pointer',
            boxShadow: '0 6px 20px rgba(5, 150, 105, 0.5)',
            transition: 'all 0.3s ease'
          }}
        >
          {isProcessing ? 'Processing...' : 'Process Video'}
        </button>
      </div>

      {results.length > 0 && (
        <div style={{ 
          backgroundColor: 'rgba(15, 23, 42, 0.9)', 
          padding: '30px', 
          borderRadius: '16px',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.4)',
          border: '1px solid rgba(59, 130, 246, 0.2)'
        }}>
          <h3 style={{ 
            fontSize: '1.4rem', 
            color: '#f8fafc', 
            marginBottom: '24px',
            fontWeight: 600,
            borderBottom: '1px solid rgba(59, 130, 246, 0.3)',
            paddingBottom: '10px'
          }}>Results</h3>
          <div style={{ display: 'grid', gap: '14px' }}>
            {results.map((result) => (
              <div 
                key={result.segment} 
                style={{ 
                  padding: '18px',
                  borderRadius: '10px',
                  border: '1px solid rgba(59, 130, 246, 0.25)',
                  backgroundColor: 'rgba(30, 41, 59, 0.6)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}
              >
                {result.success ? (
                  <>
                    <div>
                      <p style={{ 
                        fontSize: '1.1rem', 
                        color: '#f1f5f9', 
                        margin: 0,
                        fontWeight: 600
                      }}>
                        Segment {result.segment}
                        {result.label && <span style={{ 
                          fontWeight: 400,
                          color: '#94a3b8',
                          marginLeft: '12px'
                        }}>
                          - {result.label}
                        </span>}
                      </p>
                    </div>
                    <button 
                      onClick={() => handleDownloadSegment(result.segment)}
                      style={{
                        backgroundColor: '#2563eb',
                        color: 'white',
                        border: 'none',
                        padding: '10px 22px',
                        borderRadius: '8px',
                        fontSize: '1rem',
                        fontWeight: 500,
                        cursor: 'pointer',
                        boxShadow: '0 2px 8px rgba(37, 99, 235, 0.4)',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      Download ZIP
                    </button>
                  </>
                ) : (
                  <div style={{ color: '#fecaca' }}>
                    Segment {result.segment} Failed: {result.error}
                  </div>
                )}
              </div>
            ))}
          </div>

          {results.some(r => r.success) && (
            <div style={{ marginTop: '24px', textAlign: 'center' }}>
              <button 
                onClick={handleDownloadAll}
                style={{
                  backgroundColor: '#7c3aed',
                  color: 'white',
                  border: 'none',
                  padding: '12px 34px',
                  borderRadius: '10px',
                  fontSize: '1.1rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  boxShadow: '0 4px 16px rgba(124, 58, 237, 0.5)',
                  transition: 'all 0.3s ease'
                }}
              >
                Download All ZIPs
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default App