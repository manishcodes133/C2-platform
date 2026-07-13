#pragma once


// CChannelDlg dialog

class CChannelDlg : public CDialog
{
	DECLARE_DYNAMIC(CChannelDlg)

public:
	CChannelDlg(TCHAR* pTitle, int nChannel, int nMin=1, int nMax=5, CWnd* pParent = NULL);   // standard constructor
	virtual ~CChannelDlg();

// Dialog Data
	enum { IDD = IDD_CHANNEL };

protected:
	virtual void DoDataExchange(CDataExchange* pDX);    // DDX/DDV support

	DECLARE_MESSAGE_MAP()
public:
	CString m_szTitle;
	int m_nMin;
	int m_nMax;
	int m_nChannel;
	CSpinButtonCtrl m_spnChannel;
	int GetChannel(void) { return m_nChannel; }
	virtual BOOL OnInitDialog();
};
