#pragma once


// CControlsDlg dialog

class CControlsDlg : public CDialog
{
	DECLARE_DYNAMIC(CControlsDlg)

public:
	CControlsDlg(int nDevice, CWnd* pParent = NULL);   // standard constructor
	virtual ~CControlsDlg();

// Dialog Data
	enum { IDD = IDD_CONTROLS };

protected:
	virtual void DoDataExchange(CDataExchange* pDX);    // DDX/DDV support

	DECLARE_MESSAGE_MAP()
public:
	int m_nDevice;
	CSpinButtonCtrl m_spnDevice;
	int GetDevice(void) { return m_nDevice; }
	CString m_szControls;
	BYTE* GetControls(int& nLen);
	virtual BOOL OnInitDialog();
	afx_msg void OnBnClickedSet();
};
