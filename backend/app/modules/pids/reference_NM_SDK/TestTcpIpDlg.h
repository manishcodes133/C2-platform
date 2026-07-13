// TestTcpIpDlg.h : header file
//

#pragma once
#include "afxwin.h"
#include "NMTcpip.h"


// CTestTcpIpDlg dialog
class CTestTcpIpDlg : public CDialog
{
// Construction
public:
	CTestTcpIpDlg(CWnd* pParent = NULL);	// standard constructor

// Dialog Data
	enum { IDD = IDD_TESTTCPIP_DIALOG };

	protected:
	virtual void DoDataExchange(CDataExchange* pDX);	// DDX/DDV support


// Implementation
protected:
	HICON m_hIcon;
	int m_bShowStatus;
#define MAX_ADDR 200
	short m_nDevcType[MAX_ADDR+1];
	static CString szDist[];
	static CString szVeloc[];

	// Generated message map functions
	virtual BOOL OnInitDialog();
	afx_msg void OnSysCommand(UINT nID, LPARAM lParam);
	afx_msg void OnPaint();
	virtual void OnCancel();
	afx_msg HCURSOR OnQueryDragIcon();
	DECLARE_MESSAGE_MAP()
public:
	afx_msg void OnDisplayStatus();
	afx_msg void OnMiscConnect();
	LRESULT OnRxMsg(WPARAM wParam, LPARAM lParam);
	LRESULT OnNMClose(WPARAM wParam, LPARAM lParam);
	void NMDisconnect(void);
	CListBox m_lbxMessages;
	void SetText(CString szMessage);
	void GetAllDesc(NM_D_DEVC_TYPE* pDevc);
	UINT_PTR idTimer;
	int GetDevice() { return m_nDevice; };
	int GetControl() { return m_nControl; };
	
private:
	bool m_bPause;
	bool m_bPlotting;
	int m_nInfoWidth;
	int m_nDevice;
	int m_nDiag;
	int m_nAlarm;
	int m_nControl;
	WORD m_wControls[ 32 ];
	int m_nChannel;
	TCHAR m_szFolder[ _MAX_PATH ];
public:
	afx_msg void OnFileSaveAs();
	afx_msg void OnDisplayPause();
	afx_msg void OnDisplayResume();
	afx_msg void OnDisplayClear();
	CNmSocket* m_pNMSocket;
	afx_msg void OnMiscDisconnect();
	afx_msg void OnMiscReqVersion();
	afx_msg void OnMiscCommStatus();
	afx_msg void OnMiscDevicetype();
	afx_msg void OnMiscReqDbVer();
	afx_msg void OnMiscReqDiagAlarms();
	afx_msg void OnMiscReqSensorInUse();
	afx_msg void OnMiscReqSensorAlarm();
	afx_msg void OnMiscReqSensorAlarms();
	afx_msg void OnMiscReqFilteredAlarm();
	afx_msg void OnMiscReqFilteredAlarms();
	afx_msg void OnMiscSetShunt();
	afx_msg void OnMiscSetShunts();
	afx_msg void OnMiscReqShunts();
	afx_msg void OnMiscReqControlInUse();
	afx_msg void OnMiscSetControl();
	afx_msg void OnMiscSetControls();
	afx_msg void OnMiscReqControls();
	afx_msg void OnMiscStandby();
	afx_msg void OnMiscMateStatus();
	afx_msg void OnMiscReqAudioFolder();
	afx_msg void OnMiscSetAudioFolder();
	afx_msg void OnMiscReqDeviceStatus();
	afx_msg void OnMiscReqNetworkDesc();
	afx_msg void OnMiscReqDeviceDesc();
	afx_msg void OnMiscReqDeviceSmryInUse();
	afx_msg void OnMiscReqDiagDesc();
	afx_msg void OnMiscReqAlarmDesc();
	afx_msg void OnMiscReqControlDesc();
	afx_msg void OnMiscReqDeviceSmry();
	afx_msg void OnMiscReqSmryDesc();
	afx_msg void OnMiscReqSensorTrbl();
	afx_msg void OnMiscReqPlotData();
	afx_msg void OnMiscReqPreA();
	afx_msg void OnMiscReqRanges();
	afx_msg void OnMiscReqPaths();
};
